import OpenAI from "openai";
import type { AiProvider } from "@/lib/db";

export interface GenerateImageResult {
  imageBase64: string;
  mimeType: string;
  provider: AiProvider;
}

type AllowedQuality = "low" | "medium" | "high" | "xhigh" | "max" | "auto";
type AllowedSize = "1024x1024" | "1024x1536" | "1536x1024" | "auto";

function resolveQuality(raw?: string): AllowedQuality {
  if (
    raw === "low" ||
    raw === "medium" ||
    raw === "high" ||
    raw === "xhigh" ||
    raw === "max" ||
    raw === "auto"
  ) {
    return raw;
  }
  return "medium";
}

function resolveSize(raw?: string): AllowedSize {
  if (
    raw === "1024x1024" ||
    raw === "1024x1536" ||
    raw === "1536x1024" ||
    raw === "auto"
  ) {
    return raw;
  }
  return "1024x1024";
}

function enrichPromptForStorybook(imagePrompt: string): string {
  return `${imagePrompt.trim()}\n\nStrict constraint: No text, no words, no letters, no captions, no speech bubbles, and no watermarks anywhere in the image.`;
}

/**
 * Generates a storybook illustration directly via OpenAI.
 */
export async function generateStorybookImage(
  imagePrompt: string
): Promise<GenerateImageResult> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  const model =
    process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-2.5-sunburst";
  const quality = resolveQuality(process.env.OPENAI_IMAGE_QUALITY?.trim());
  const size = resolveSize(process.env.OPENAI_IMAGE_SIZE?.trim());

  const openai = new OpenAI({ apiKey });

  console.info(
    `[AI:imageGenerator] Calling OpenAI (${model}, quality=${quality}, size=${size})`
  );

  const response = await openai.images.generate({
    model,
    prompt: enrichPromptForStorybook(imagePrompt),
    n: 1,
    size,
    quality,
    output_format: "png",
  });

  const firstImage = response.data?.[0];
  if (!firstImage?.b64_json) {
    throw new Error("OpenAI image generation returned no base64 image data");
  }

  return {
    imageBase64: firstImage.b64_json,
    mimeType: "image/png",
    provider: "openai",
  };
}
