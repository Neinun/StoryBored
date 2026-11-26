import OpenAI from "openai";
import type { AiProvider } from "@/lib/db";

export interface CharacterProfileInput {
  name: string;
  visualProfile: string;
}

export interface PreparePromptInput {
  bookTitle: string;
  author?: string;
  highlightedText: string;
  surroundingText: string;
  existingArtStyle?: string;
  existingCharacters?: CharacterProfileInput[];
}

export interface PreparePromptResult {
  imagePrompt: string;
  contextSummary: string;
  artStyle: string;
  characterUpdates: CharacterProfileInput[];
  provider: AiProvider;
}

const DEFAULT_ART_STYLE =
  "Rich editorial storybook illustration in warm gouache and delicate ink linework, expressive realistic proportions, warm golden atmospheric lighting, cohesive palette, detailed period setting.";

const PROMPT_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "imagePrompt",
    "contextSummary",
    "artStyle",
    "characterUpdates",
  ],
  properties: {
    imagePrompt: { type: "string" },
    contextSummary: { type: "string" },
    artStyle: { type: "string" },
    characterUpdates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "visualProfile"],
        properties: {
          name: { type: "string" },
          visualProfile: { type: "string" },
        },
      },
    },
  },
} as const;

function buildSystemInstruction(): string {
  return [
    "You are an expert literary art director maintaining strict visual continuity across an entire illustrated book.",
    "Given a book's title, author, a highlighted passage, surrounding context, and the book's existing Character & Style Bible, return JSON matching the schema:",
    "1. `imagePrompt`: A vivid, concrete scene prompt for the illustration.",
    "2. `contextSummary`: 1-2 spoiler-free sentences describing the scene.",
    "3. `artStyle`: If an `existingArtStyle` is provided, return it verbatim. Otherwise, write one complete sentence defining a cohesive storybook art style suited to the book's era and genre (e.g., 'Warm editorial storybook illustration in rich gouache and fine ink linework, expressive realistic proportions, golden atmospheric lighting, and a cohesive vintage palette.').",
    "4. `characterUpdates`: An array of `{ name, visualProfile }` for EVERY named character appearing in the highlighted passage (or directly depicted in the scene) who is NOT already present in `existingCharacters`.",
    "",
    "CRITICAL CONSISTENCY RULES:",
    "- You MUST check the highlighted passage for named people (for example 'Mrs Reddy', 'Mrs Iyengar', 'Kaveri', etc.). If ANY named character in the scene is not already in `existingCharacters`, you MUST add them to `characterUpdates`. Never return an empty `characterUpdates` array when new named characters appear in the highlight.",
    "- For EVERY character already in `existingCharacters` who appears in the scene, embed their EXACT locked `visualProfile` physical traits (age, build, skin tone, face shape, eyes/brows, hair, and permanent distinguishing marks) directly inside `imagePrompt`.",
    "- For each new character in `characterUpdates`, write a hyper-specific, concrete `visualProfile` covering ONLY permanent physical and facial traits: approximate age, build, ethnicity/skin tone, face shape, eyes, eyebrows, nose/chin, hairstyle/color, and permanent distinguishing features (such as spectacles, dimples, facial hair, scars, or bindi). DO NOT include clothing, dresses, saris, suits, or temporary outfits in `visualProfile` so outfits can change naturally across chapters.",
    "- Determine each character's clothing/attire fresh from the current highlighted passage and surrounding context (or period-appropriate attire if unstated), rather than locking outfits across scenes.",
    "- Embed `artStyle` verbatim inside `imagePrompt` so every page looks painted by the same illustrator.",
    "- NEVER spoil future plot events beyond the provided excerpt.",
    "- Explicitly state in `imagePrompt`: NO text, NO words, NO letters, NO book titles, and NO speech bubbles.",
  ].join("\n");
}

function buildUserPrompt(input: PreparePromptInput): string {
  const safeAuthor = input.author?.trim() || "Unknown Author";
  const trimmedSurrounding = input.surroundingText.trim().slice(0, 6000);
  const trimmedHighlight = input.highlightedText.trim().slice(0, 2000);

  const lockedStyle = input.existingArtStyle?.trim();
  const existingChars = (input.existingCharacters ?? []).slice(0, 25);

  const bibleSection = [
    lockedStyle
      ? `Locked Book Art Style (reuse verbatim): ${lockedStyle}`
      : `Locked Book Art Style: (None yet — define one complete storybook art-style sentence.)`,
    existingChars.length > 0
      ? [
          "Existing Character Bible (already saved — preserve faces, hair, age, build, and permanent features verbatim whenever these characters appear; do NOT repeat them in `characterUpdates`):",
          ...existingChars.map((c) => `- ${c.name}: ${c.visualProfile}`),
        ].join("\n")
      : "Existing Character Bible: (Empty — you MUST extract every named character appearing in the highlight into `characterUpdates` using permanent physical/facial traits only, with NO clothing.)",
  ].join("\n\n");

  return [
    `Book Title: ${input.bookTitle.trim()}`,
    `Author: ${safeAuthor}`,
    "",
    bibleSection,
    "",
    "Highlighted Passage to Illustrate:",
    `"""`,
    trimmedHighlight,
    `"""`,
    "",
    "Surrounding Book Context (1-2 pages around the highlight):",
    `"""`,
    trimmedSurrounding,
    `"""`,
  ].join("\n");
}

function parseJsonResult(
  rawText: string,
  fallbackArtStyle?: string
): {
  imagePrompt: string;
  contextSummary: string;
  artStyle: string;
  characterUpdates: CharacterProfileInput[];
} {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");

  const parsed = JSON.parse(cleaned) as {
    imagePrompt?: unknown;
    contextSummary?: unknown;
    artStyle?: unknown;
    characterUpdates?: unknown;
  };

  if (
    typeof parsed.imagePrompt !== "string" ||
    !parsed.imagePrompt.trim()
  ) {
    throw new Error("OpenAI response missing valid imagePrompt string");
  }

  const contextSummary =
    typeof parsed.contextSummary === "string" && parsed.contextSummary.trim()
      ? parsed.contextSummary.trim()
      : "Storybook scene crafted from the selected passage and surrounding context.";

  const artStyle =
    fallbackArtStyle?.trim() ||
    (typeof parsed.artStyle === "string" && parsed.artStyle.trim()
      ? parsed.artStyle.trim()
      : DEFAULT_ART_STYLE);

  const characterUpdates: CharacterProfileInput[] = [];
  if (Array.isArray(parsed.characterUpdates)) {
    for (const item of parsed.characterUpdates) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as { name?: unknown }).name === "string" &&
        typeof (item as { visualProfile?: unknown }).visualProfile === "string"
      ) {
        const name = (item as { name: string }).name.trim();
        const visualProfile = (
          item as { visualProfile: string }
        ).visualProfile.trim();
        if (name && visualProfile) {
          characterUpdates.push({ name, visualProfile });
        }
      }
    }
  }

  return {
    imagePrompt: parsed.imagePrompt.trim(),
    contextSummary,
    artStyle,
    characterUpdates,
  };
}

/**
 * Generates a visual-continuity-locked storybook illustration prompt via OpenAI.
 */
export async function prepareIllustrationPrompt(
  input: PreparePromptInput
): Promise<PreparePromptResult> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  const model = process.env.OPENAI_TEXT_MODEL?.trim() || "gpt-4o-mini";
  const openai = new OpenAI({ apiKey });

  console.info(
    `[AI:promptBuilder] Calling OpenAI (${model}) with ${input.existingCharacters?.length ?? 0} locked characters`
  );

  const completion = await openai.chat.completions.create({
    model,
    temperature: 0.65,
    max_completion_tokens: 1000,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "storybook_prompt_bundle",
        strict: true,
        schema: PROMPT_RESPONSE_SCHEMA,
      },
    },
    messages: [
      { role: "system", content: buildSystemInstruction() },
      { role: "user", content: buildUserPrompt(input) },
    ],
  });

  const rawText = completion.choices[0]?.message?.content;
  if (!rawText) {
    throw new Error("OpenAI returned an empty completion");
  }

  const parsed = parseJsonResult(rawText, input.existingArtStyle);
  console.info(
    `[AI:promptBuilder] Extracted ${parsed.characterUpdates.length} new character(s): ${parsed.characterUpdates.map((c) => c.name).join(", ") || "none"}`
  );

  return {
    ...parsed,
    provider: "openai",
  };
}
