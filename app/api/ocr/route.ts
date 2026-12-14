import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireUser } from "@/lib/api";

const OcrResultSchema = z.object({
  title: z.string().min(1),
  category: z.enum(["utility", "groceries", "other"]),
  total_cents: z.number().int().positive(),
  bill_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  const { unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return jsonError("GEMINI_API_KEY is not configured", 503);

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("image");
  if (!(file instanceof File)) {
    return jsonError("Missing image file", 400);
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return jsonError("Unsupported image type; use JPEG, PNG, or WebP", 400);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return jsonError("Image exceeds 10MB limit", 400);
  }

  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      { inlineData: { mimeType: file.type, data: base64 } },
      {
        text: [
          "Extract the Malaysian household bill/receipt details as JSON with keys:",
          "- title: short merchant or bill name (e.g. 'Bil elektrik TNB', 'Jaya Grocer')",
          "- category: one of 'utility', 'groceries', 'other'",
          "- total_cents: integer total amount in sen (e.g. RM 64.50 => 6450)",
          "- bill_date: YYYY-MM-DD or null if unreadable",
        ].join("\n"),
      },
    ],
    config: { responseMimeType: "application/json" },
  });

  const rawText = response.text;
  if (!rawText) return jsonError("Empty OCR response", 502);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return jsonError("Invalid JSON from OCR model", 502);
  }

  const result = OcrResultSchema.safeParse(parsedJson);
  if (!result.success) {
    return jsonError("Could not extract valid bill fields from receipt", 422);
  }

  return NextResponse.json(result.data);
}
