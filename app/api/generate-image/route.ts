import { NextResponse } from "next/server";
import { generateStorybookImage } from "@/lib/ai/imageGenerator";
import {
  parseJsonBody,
  sanitizeApiError,
  verifySameOrigin,
} from "@/lib/ai/security";

export const maxDuration = 60;

interface GenerateImageRequestBody {
  imagePrompt?: unknown;
}

export async function POST(request: Request) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  const body = await parseJsonBody<GenerateImageRequestBody>(request);
  if (!body) {
    return NextResponse.json(
      { error: "Request body must be a valid JSON object." },
      { status: 400 }
    );
  }

  try {
    const imagePrompt =
      typeof body.imagePrompt === "string"
        ? body.imagePrompt.trim().slice(0, 2500)
        : "";

    if (!imagePrompt) {
      return NextResponse.json(
        { error: "imagePrompt is required and cannot be empty." },
        { status: 400 }
      );
    }

    const result = await generateStorybookImage(imagePrompt);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API:/api/generate-image] Request failed:", error);
    return NextResponse.json(
      {
        error: sanitizeApiError(
          error,
          "Failed to generate storybook illustration."
        ),
      },
      { status: 500 }
    );
  }
}
