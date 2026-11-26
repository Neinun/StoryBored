"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import IllustrationPanel, {
  type GenerationStage,
} from "@/components/IllustrationPanel";
import PdfReader, {
  type VisualiseSelectionPayload,
} from "@/components/PdfReader";
import {
  addIllustration,
  deleteCharacter,
  deleteIllustration,
  getBook,
  getCharactersForBook,
  getIllustrationsForBook,
  saveCharacter,
  updateBookArtStyle,
  updateBookLastPage,
  updateIllustrationImage,
  upsertBookCharacters,
  type AiProvider,
  type BookRecord,
  type CharacterRecord,
  type IllustrationRecord,
} from "@/lib/db";
import { base64ToBlob } from "@/lib/pdf";

function ReaderLoadingFallback() {
  return (
    <div className="h-screen flex flex-col items-center justify-center gap-3 bg-[#f7f3eb] text-[#5c5143]">
      <Loader2 className="w-7 h-7 animate-spin text-amber-700" />
      <p className="text-sm font-medium">Loading book from IndexedDB...</p>
    </div>
  );
}

function ReaderContent() {
  const params = useParams<{ bookId: string }>();
  const bookId = Number.parseInt(params.bookId ?? "", 10);

  const isInvalidBookId = Number.isNaN(bookId);
  const [book, setBook] = useState<BookRecord | null>(null);
  const [illustrations, setIllustrations] = useState<IllustrationRecord[]>([]);
  const [characters, setCharacters] = useState<CharacterRecord[]>([]);
  const [styleUpdatedAt, setStyleUpdatedAt] = useState<number>(0);
  const [loading, setLoading] = useState(!isInvalidBookId);
  const [notFound, setNotFound] = useState(isInvalidBookId);

  const [currentPage, setCurrentPage] = useState(1);
  const [panelOpen, setPanelOpen] = useState(true);
  const [activeIllustrationId, setActiveIllustrationId] = useState<
    number | null
  >(null);

  const [generationStage, setGenerationStage] =
    useState<GenerationStage>("idle");
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [pendingQuote, setPendingQuote] = useState<string | null>(null);
  const [isRegenerating, setIsRegenerating] = useState(false);

  useEffect(() => {
    if (isInvalidBookId) {
      return;
    }

    let cancelled = false;

    Promise.all([
      getBook(bookId),
      getIllustrationsForBook(bookId),
      getCharactersForBook(bookId),
    ])
      .then(([loadedBook, loadedIllustrations, loadedCharacters]) => {
        if (cancelled) return;
        if (!loadedBook) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setBook(loadedBook);
        setIllustrations(loadedIllustrations);
        setCharacters(loadedCharacters);
        setCurrentPage(
          Math.max(1, Math.min(loadedBook.lastPage || 1, loadedBook.totalPages))
        );
        if (loadedIllustrations.length > 0) {
          setActiveIllustrationId(loadedIllustrations[0].id ?? null);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load reader data:", err);
        setNotFound(true);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, isInvalidBookId]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      if (!book || typeof book.id !== "number") return;
      const clamped = Math.max(1, Math.min(nextPage, book.totalPages));
      setCurrentPage(clamped);
      void updateBookLastPage(book.id, clamped);
    },
    [book]
  );

  const handleSelectIllustration = useCallback((ill: IllustrationRecord) => {
    setActiveIllustrationId(ill.id ?? null);
    setGenerationError(null);
    setPanelOpen(true);
  }, []);

  const handleVisualiseSelection = useCallback(
    async (payload: VisualiseSelectionPayload) => {
      if (!book || typeof book.id !== "number") return;

      setPanelOpen(true);
      setGenerationError(null);
      setPendingQuote(payload.selectedText);
      setGenerationStage("context");

      try {
        // Step 1: Prepare prompt with locked Character & Style Bible
        const promptRes = await fetch("/api/prepare-prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bookTitle: book.title,
            author: book.author,
            highlightedText: payload.selectedText,
            surroundingText: payload.surroundingText,
            existingArtStyle: book.artStyle,
            existingCharacters: characters.map((c) => ({
              name: c.name,
              visualProfile: c.visualProfile,
            })),
          }),
        });

        const promptData = (await promptRes.json()) as {
          imagePrompt?: string;
          contextSummary?: string;
          artStyle?: string;
          characterUpdates?: Array<{ name: string; visualProfile: string }>;
          provider?: AiProvider;
          error?: string;
        };

        if (!promptRes.ok || !promptData.imagePrompt) {
          throw new Error(
            promptData.error || "Failed to prepare illustration prompt."
          );
        }

        // Persist newly locked book art style & characters in IndexedDB
        if (!book.artStyle && promptData.artStyle) {
          await updateBookArtStyle(book.id, promptData.artStyle);
          setBook((prev) =>
            prev ? { ...prev, artStyle: promptData.artStyle } : prev
          );
        }
        if (
          Array.isArray(promptData.characterUpdates) &&
          promptData.characterUpdates.length > 0
        ) {
          const updatedChars = await upsertBookCharacters(
            book.id,
            promptData.characterUpdates
          );
          setCharacters(updatedChars);
        }

        // Step 2: Paint illustration
        setGenerationStage("painting");
        const imageRes = await fetch("/api/generate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imagePrompt: promptData.imagePrompt,
          }),
        });

        const imageData = (await imageRes.json()) as {
          imageBase64?: string;
          mimeType?: string;
          provider?: AiProvider;
          error?: string;
        };

        if (!imageRes.ok || !imageData.imageBase64) {
          throw new Error(
            imageData.error || "Failed to generate illustration image."
          );
        }

        const imageBlob = base64ToBlob(
          imageData.imageBase64,
          imageData.mimeType || "image/png"
        );

        const newRecord: Omit<IllustrationRecord, "id" | "createdAt"> = {
          bookId: book.id,
          pageNumber: payload.pageNumber,
          selectedText: payload.selectedText,
          rects: payload.rects,
          imagePrompt: promptData.imagePrompt,
          contextSummary: promptData.contextSummary || "",
          imageBlob,
          textProvider: promptData.provider || "openai",
          imageProvider: imageData.provider || "openai",
        };

        const insertedId = await addIllustration(newRecord);
        const savedRecord: IllustrationRecord = {
          ...newRecord,
          id: insertedId,
          createdAt: Date.now(),
        };

        setIllustrations((prev) => [...prev, savedRecord]);
        setActiveIllustrationId(insertedId);
      } catch (err) {
        console.error("Visualisation pipeline error:", err);
        setGenerationError(
          err instanceof Error
            ? err.message
            : "Something went wrong while generating the illustration."
        );
      } finally {
        setGenerationStage("idle");
        setPendingQuote(null);
      }
    },
    [book, characters]
  );

  const handleRegenerate = useCallback(
    async (ill: IllustrationRecord) => {
      if (typeof ill.id !== "number" || !book) return;
      setIsRegenerating(true);
      setGenerationError(null);

      try {
        let nextPrompt = ill.imagePrompt;
        let nextSummary = ill.contextSummary;
        let nextTextProvider = ill.textProvider;

        const bibleEditedAfterIll =
          characters.length === 0 ||
          !book.artStyle ||
          styleUpdatedAt > ill.createdAt ||
          characters.some((c) => c.updatedAt > ill.createdAt);

        // If the Bible has no characters yet or was edited after this image was made,
        // refresh the scene prompt first so characters are extracted/applied.
        if (bibleEditedAfterIll) {
          const promptRes = await fetch("/api/prepare-prompt", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              bookTitle: book.title,
              author: book.author,
              highlightedText: ill.selectedText,
              surroundingText: ill.contextSummary || ill.selectedText,
              existingArtStyle: book.artStyle,
              existingCharacters: characters.map((c) => ({
                name: c.name,
                visualProfile: c.visualProfile,
              })),
            }),
          });
          const promptData = (await promptRes.json()) as {
            imagePrompt?: string;
            contextSummary?: string;
            artStyle?: string;
            characterUpdates?: Array<{ name: string; visualProfile: string }>;
            provider?: AiProvider;
            error?: string;
          };
          if (!promptRes.ok || !promptData.imagePrompt) {
            throw new Error(
              promptData.error || "Failed to refresh prompt from Character Bible."
            );
          }

          if (!book.artStyle && promptData.artStyle && typeof book.id === "number") {
            await updateBookArtStyle(book.id, promptData.artStyle);
            setBook((prev) =>
              prev ? { ...prev, artStyle: promptData.artStyle } : prev
            );
          }
          if (
            typeof book.id === "number" &&
            Array.isArray(promptData.characterUpdates) &&
            promptData.characterUpdates.length > 0
          ) {
            const updatedChars = await upsertBookCharacters(
              book.id,
              promptData.characterUpdates
            );
            setCharacters(updatedChars);
          }

          nextPrompt = promptData.imagePrompt;
          nextSummary = promptData.contextSummary || nextSummary;
          nextTextProvider = promptData.provider || "openai";
        }

        const imageRes = await fetch("/api/generate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imagePrompt: nextPrompt }),
        });

        const imageData = (await imageRes.json()) as {
          imageBase64?: string;
          mimeType?: string;
          provider?: AiProvider;
          error?: string;
        };

        if (!imageRes.ok || !imageData.imageBase64) {
          throw new Error(
            imageData.error || "Failed to regenerate illustration."
          );
        }

        const imageBlob = base64ToBlob(
          imageData.imageBase64,
          imageData.mimeType || "image/png"
        );
        const imageProvider = imageData.provider || "openai";

        await updateIllustrationImage(ill.id, {
          imageBlob,
          imageProvider,
          imagePrompt: nextPrompt,
          contextSummary: nextSummary,
          textProvider: nextTextProvider,
        });

        setIllustrations((prev) =>
          prev.map((item) =>
            item.id === ill.id
              ? {
                  ...item,
                  imageBlob,
                  imageProvider,
                  imagePrompt: nextPrompt,
                  contextSummary: nextSummary,
                  textProvider: nextTextProvider,
                }
              : item
          )
        );
      } catch (err) {
        console.error("Regeneration failed:", err);
        setGenerationError(
          err instanceof Error ? err.message : "Failed to regenerate image."
        );
      } finally {
        setIsRegenerating(false);
      }
    },
    [book, characters, styleUpdatedAt]
  );

  const handleDeleteIllustration = useCallback(
    async (ill: IllustrationRecord) => {
      if (typeof ill.id !== "number") return;
      await deleteIllustration(ill.id);
      setIllustrations((prev) => {
        const next = prev.filter((item) => item.id !== ill.id);
        if (activeIllustrationId === ill.id) {
          setActiveIllustrationId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeIllustrationId]
  );

  const handleSaveArtStyle = useCallback(
    async (nextStyle: string) => {
      if (!book || typeof book.id !== "number") return;
      await updateBookArtStyle(book.id, nextStyle);
      setBook((prev) => (prev ? { ...prev, artStyle: nextStyle } : prev));
      setStyleUpdatedAt(Date.now());
    },
    [book]
  );

  const handleSaveCharacter = useCallback(
    async (character: { id?: number; name: string; visualProfile: string }) => {
      if (!book || typeof book.id !== "number") return;
      const updated = await saveCharacter(book.id, character);
      setCharacters(updated);
    },
    [book]
  );

  const handleDeleteCharacter = useCallback(async (characterId: number) => {
    await deleteCharacter(characterId);
    setCharacters((prev) => prev.filter((c) => c.id !== characterId));
  }, []);

  if (loading) {
    return <ReaderLoadingFallback />;
  }

  if (notFound || !book) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-[#f7f3eb] px-4 text-center">
        <h1 className="font-serif text-2xl font-semibold text-[#1f1b16]">
          Book not found
        </h1>
        <p className="text-sm text-[#6a5e4e] max-w-md">
          This book isn&apos;t present in this browser&apos;s IndexedDB library.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1f1b16] text-white text-sm font-semibold hover:bg-amber-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Library
        </Link>
      </div>
    );
  }

  const activeIllustration =
    illustrations.find((ill) => ill.id === activeIllustrationId) ?? null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col lg:flex-row bg-[#ede6d8]">
      <PdfReader
        book={book}
        illustrations={illustrations}
        currentPage={currentPage}
        onPageChange={handlePageChange}
        onSelectIllustration={handleSelectIllustration}
        activeIllustrationId={activeIllustrationId}
        onVisualiseSelection={handleVisualiseSelection}
        isGenerating={generationStage !== "idle"}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((prev) => !prev)}
      />

      <IllustrationPanel
        bookTitle={book.title}
        artStyle={book.artStyle}
        characters={characters}
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
        activeIllustration={activeIllustration}
        illustrations={illustrations}
        generationStage={generationStage}
        generationError={generationError}
        pendingQuote={pendingQuote}
        isRegenerating={isRegenerating}
        onSelectIllustration={handleSelectIllustration}
        onJumpToPage={handlePageChange}
        onRegenerate={handleRegenerate}
        onDelete={handleDeleteIllustration}
        onSaveArtStyle={handleSaveArtStyle}
        onSaveCharacter={handleSaveCharacter}
        onDeleteCharacter={handleDeleteCharacter}
      />
    </div>
  );
}

export default function ReaderPage() {
  return (
    <Suspense fallback={<ReaderLoadingFallback />}>
      <ReaderContent />
    </Suspense>
  );
}
