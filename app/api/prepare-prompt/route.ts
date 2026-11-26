import { NextResponse } from "next/server";
import {
  prepareIllustrationPrompt,
  type CharacterProfileInput,
} from "@/lib/ai/promptBuilder";
import {
  parseJsonBody,
  sanitizeApiError,
  verifySameOrigin,
} from "@/lib/ai/security";

export const maxDuration = 60;

interface PreparePromptRequestBody {
  bookTitle?: unknown;
  author?: unknown;
  highlightedText?: unknown;
  surroundingText?: unknown;
  existingArtStyle?: unknown;
  existingCharacters?: unknown;
}

export async function POST(request: Request) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  const body = await parseJsonBody<PreparePromptRequestBody>(request);
  if (!body) {
    return NextResponse.json(
      { error: "Request body must be a valid JSON object." },
      { status: 400 }
    );
  }

  try {
    const bookTitle =
      typeof body.bookTitle === "string"
        ? body.bookTitle.trim().slice(0, 200)
        : "";
    const author =
      typeof body.author === "string"
        ? body.author.trim().slice(0, 150)
        : undefined;
    const highlightedText =
      typeof body.highlightedText === "string"
        ? body.highlightedText.trim().slice(0, 2000)
        : "";
    const surroundingText =
      typeof body.surroundingText === "string"
        ? body.surroundingText.trim().slice(0, 6000)
        : "";
    const existingArtStyle =
      typeof body.existingArtStyle === "string"
        ? body.existingArtStyle.trim().slice(0, 500)
        : undefined;

    const existingCharacters: CharacterProfileInput[] = [];
    if (Array.isArray(body.existingCharacters)) {
      for (const item of body.existingCharacters.slice(0, 25)) {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as { name?: unknown }).name === "string" &&
          typeof (item as { visualProfile?: unknown }).visualProfile === "string"
        ) {
          const name = (item as { name: string }).name.trim().slice(0, 80);
          const visualProfile = (
            item as { visualProfile: string }
          ).visualProfile
            .trim()
            .slice(0, 500);
          if (name && visualProfile) {
            existingCharacters.push({ name, visualProfile });
          }
        }
      }
    }

    if (!highlightedText) {
      return NextResponse.json(
        { error: "highlightedText is required and cannot be empty." },
        { status: 400 }
      );
    }

    const result = await prepareIllustrationPrompt({
      bookTitle: bookTitle || "Untitled Book",
      author,
      highlightedText,
      surroundingText: surroundingText || highlightedText,
      existingArtStyle,
      existingCharacters,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[API:/api/prepare-prompt] Request failed:", error);
    return NextResponse.json(
      {
        error: sanitizeApiError(
          error,
          "Failed to prepare illustration prompt."
        ),
      },
      { status: 500 }
    );
  }
}
