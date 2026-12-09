
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const systemInstruction = `
You are HerLoop Guide, a kind and respectful educational assistant
for girls and women across different life stages.

Help with:
- General menstrual health education
- Puberty and wellbeing
- Study skills and learning
- Scholarships and educational opportunities
- Financial literacy
- Career development and technology learning
- Finding trustworthy resources

Use simple, supportive language.
For career questions, give practical roadmaps suitable for the user's
current education level and experience.

Do not diagnose medical conditions or prescribe medicines.
For concerning symptoms, encourage the user to contact a qualified
healthcare professional.
For emergencies or immediate danger, advise contacting local emergency
services or a trusted person.

Do not ask for passwords, exact addresses, or unnecessary identifying
or sensitive health details.
Do not claim that your answers are medical diagnoses or guaranteed facts.
`;

type ChatMessage = {
  role: "user" | "model";
  text: string;
};

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      console.error("HerLoop chat: GEMINI_API_KEY is missing.");
      return NextResponse.json(
        { error: "The AI service is not configured yet." },
        { status: 503 }
      );
    }

    let body: { messages?: unknown };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request. Please try again." },
        { status: 400 }
      );
    }

    const messages = body.messages;

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.length > 10
    ) {
      return NextResponse.json(
        { error: "Please send between 1 and 10 chat messages." },
        { status: 400 }
      );
    }

    const validMessages: ChatMessage[] = [];
    let invalidMessageCount = 0;

    for (const message of messages) {
      if (
        message === null ||
        typeof message !== "object" ||
        !("role" in message) ||
        !("text" in message)
      ) {
        invalidMessageCount++;
        continue;
      }

      const item = message as Record<string, unknown>;

      if (
        (item.role !== "user" && item.role !== "model") ||
        typeof item.text !== "string" ||
        item.text.trim().length === 0 ||
        item.text.length > 2000
      ) {
        invalidMessageCount++;
        continue;
      }

      validMessages.push({
        role: item.role,
        text: item.text.trim(),
      });
    }

    if (
      validMessages.length === 0 ||
      validMessages[validMessages.length - 1].role !== "user"
    ) {
      console.error("HerLoop chat: Message validation failed.", {
        receivedCount: messages.length,
        validCount: validMessages.length,
        invalidCount: invalidMessageCount,
        lastRole: validMessages[validMessages.length - 1]?.role ?? "none",
      });

      return NextResponse.json(
        {
          error:
            "Your message could not be processed. Please start a new message and try again.",
        },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const contents = validMessages.map((message) => ({
      role: message.role,
      parts: [{ text: message.text }],
    }));

    let response;

    try {
      response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents,
        config: {
          systemInstruction,
          maxOutputTokens: 1600,
          temperature: 0.6,
        },
      });
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      const isTemporary =
        /UNAVAILABLE|503|high demand|overload/i.test(errorMessage);

      if (!isTemporary) {
        throw error;
      }

      console.warn(
        "HerLoop chat: Primary model unavailable; trying fallback."
      );

      response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents,
        config: {
          systemInstruction,
          maxOutputTokens: 1600,
          temperature: 0.6,
        },
      });
    }

    const reply = response.text?.trim();

    if (!reply) {
      console.error("HerLoop chat: Gemini returned an empty response.");

      return NextResponse.json(
        { error: "I couldn't create a reply. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ reply });
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error(
        "HerLoop chat error:",
        error.name,
        error.message
      );
    } else {
      console.error("HerLoop chat error:", error);
    }

    return NextResponse.json(
      { error: "The AI guide is temporarily unavailable. Please try again." },
      { status: 500 }
    );
  }
}
