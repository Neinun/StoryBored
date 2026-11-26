"use client";

import React, { useMemo, useState } from "react";
import {
  BookImage,
  Check,
  Download,
  Image as ImageIcon,
  Loader2,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  AiProvider,
  CharacterRecord,
  IllustrationRecord,
} from "@/lib/db";
import { useBlobUrl } from "@/lib/useBlobUrl";

export type GenerationStage = "idle" | "context" | "painting";

interface IllustrationPanelProps {
  bookTitle: string;
  artStyle?: string;
  characters: CharacterRecord[];
  isOpen: boolean;
  onClose: () => void;
  activeIllustration: IllustrationRecord | null;
  illustrations: IllustrationRecord[];
  generationStage: GenerationStage;
  generationError: string | null;
  pendingQuote: string | null;
  isRegenerating: boolean;
  onSelectIllustration: (illustration: IllustrationRecord) => void;
  onJumpToPage: (pageNumber: number) => void;
  onRegenerate: (illustration: IllustrationRecord) => void;
  onDelete: (illustration: IllustrationRecord) => void;
  onSaveArtStyle: (artStyle: string) => Promise<void>;
  onSaveCharacter: (character: {
    id?: number;
    name: string;
    visualProfile: string;
  }) => Promise<void>;
  onDeleteCharacter: (characterId: number) => Promise<void>;
}

function formatProviderLabel(provider: AiProvider): string {
  return provider === "gemini" ? "Gemini" : "OpenAI";
}

function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "book";
}

function GalleryThumb({
  illustration,
  isActive,
  onClick,
}: {
  illustration: IllustrationRecord;
  isActive: boolean;
  onClick: () => void;
}) {
  const thumbUrl = useBlobUrl(illustration.imageBlob);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full text-left rounded-xl border p-2.5 transition-all cursor-pointer flex gap-3 items-start ${
        isActive
          ? "bg-amber-50/90 border-amber-400 shadow-sm"
          : "bg-white border-[#e6dccb] hover:border-amber-300 hover:bg-[#fffcf5]"
      }`}
    >
      <div className="w-20 h-16 rounded-lg overflow-hidden bg-[#efe8da] shrink-0 border border-[#e6dccb]">
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbUrl}
            alt={`Page ${illustration.pageNumber} illustration`}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Page {illustration.pageNumber}
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#f4ede0] text-[#5c5143]">
            {formatProviderLabel(illustration.imageProvider)}
          </span>
        </div>
        <p className="text-xs text-[#3d342a] line-clamp-2 font-serif italic leading-snug">
          &ldquo;{illustration.selectedText}&rdquo;
        </p>
      </div>
    </button>
  );
}

export default function IllustrationPanel({
  bookTitle,
  artStyle,
  characters,
  isOpen,
  onClose,
  activeIllustration,
  illustrations,
  generationStage,
  generationError,
  pendingQuote,
  isRegenerating,
  onSelectIllustration,
  onJumpToPage,
  onRegenerate,
  onDelete,
  onSaveArtStyle,
  onSaveCharacter,
  onDeleteCharacter,
}: IllustrationPanelProps) {
  const tabContextKey = `${generationStage !== "idle" ? "gen" : "idle"}:${activeIllustration?.id ?? "none"}`;
  const [tabChoice, setTabChoice] = useState<{
    tab: "active" | "gallery" | "characters";
    contextKey: string;
  }>({ tab: "active", contextKey: tabContextKey });
  const activeTab =
    tabChoice.contextKey === tabContextKey ? tabChoice.tab : "active";
  const setActiveTab = (tab: "active" | "gallery" | "characters") =>
    setTabChoice({ tab, contextKey: tabContextKey });

  const activeImageUrl = useBlobUrl(activeIllustration?.imageBlob);
  const [showPrompt, setShowPrompt] = useState(false);

  // Book Art Style editing state
  const [editingStyle, setEditingStyle] = useState(false);
  const [styleDraft, setStyleDraft] = useState("");
  const [savingStyle, setSavingStyle] = useState(false);

  // Character Bible editing/adding state
  const [editingCharacterId, setEditingCharacterId] = useState<
    number | "new" | null
  >(null);
  const [charNameDraft, setCharNameDraft] = useState("");
  const [charProfileDraft, setCharProfileDraft] = useState("");
  const [savingChar, setSavingChar] = useState(false);

  const sortedGallery = useMemo(
    () => [...illustrations].sort((a, b) => a.pageNumber - b.pageNumber),
    [illustrations]
  );

  if (!isOpen) return null;

  const handleDownload = () => {
    if (!activeIllustration || !activeImageUrl) return;
    const link = document.createElement("a");
    link.href = activeImageUrl;
    link.download = `${slugifyFilename(bookTitle)}-page-${activeIllustration.pageNumber}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleStartEditStyle = () => {
    setStyleDraft(artStyle ?? "");
    setEditingStyle(true);
  };

  const handleSaveStyle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStyle(true);
    try {
      await onSaveArtStyle(styleDraft.trim());
      setEditingStyle(false);
    } finally {
      setSavingStyle(false);
    }
  };

  const handleStartNewCharacter = () => {
    setEditingCharacterId("new");
    setCharNameDraft("");
    setCharProfileDraft("");
  };

  const handleStartEditCharacter = (char: CharacterRecord) => {
    setEditingCharacterId(char.id ?? null);
    setCharNameDraft(char.name);
    setCharProfileDraft(char.visualProfile);
  };

  const handleSaveCharacterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!charNameDraft.trim() || !charProfileDraft.trim()) return;
    setSavingChar(true);
    try {
      await onSaveCharacter({
        id: typeof editingCharacterId === "number" ? editingCharacterId : undefined,
        name: charNameDraft.trim(),
        visualProfile: charProfileDraft.trim(),
      });
      setEditingCharacterId(null);
      setCharNameDraft("");
      setCharProfileDraft("");
    } finally {
      setSavingChar(false);
    }
  };

  return (
    <aside className="w-full sm:w-[390px] lg:w-[430px] shrink-0 h-full bg-[#fffdf9] border-l border-[#e2d8c5] flex flex-col">
      {/* Panel Header & Tabs */}
      <div className="px-3 pt-3 pb-2.5 border-b border-[#e2d8c5] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-[#f3ece0] p-1 rounded-lg min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab("active")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === "active"
                ? "bg-white text-[#1f1b16] shadow-xs"
                : "text-[#6a5e4e] hover:text-[#1f1b16]"
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Scene</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("gallery")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === "gallery"
                ? "bg-white text-[#1f1b16] shadow-xs"
                : "text-[#6a5e4e] hover:text-[#1f1b16]"
            }`}
          >
            <BookImage className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Gallery ({illustrations.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("characters")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === "characters"
                ? "bg-white text-[#1f1b16] shadow-xs"
                : "text-[#6a5e4e] hover:text-[#1f1b16]"
            }`}
          >
            <Users className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Bible ({characters.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#786b59] hover:text-[#1f1b16] hover:bg-[#f2ebde] transition-colors cursor-pointer shrink-0"
          title="Collapse panel"
          aria-label="Collapse side panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === "characters" ? (
          <div className="space-y-5">
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3 text-xs text-[#4e4336] leading-relaxed">
              Every illustration automatically locks your book&apos;s art style
              and each character&apos;s permanent physical traits (face, hair,
              age, build) here in IndexedDB—leaving outfits free to change with
              each scene.
            </div>

            {/* Book Art Style Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#786b59]">
                  <Palette className="w-3.5 h-3.5 text-amber-700" />
                  Book Art Style
                </span>
                {!editingStyle && (
                  <button
                    type="button"
                    onClick={handleStartEditStyle}
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{artStyle ? "Edit" : "Define"}</span>
                  </button>
                )}
              </div>

              {editingStyle ? (
                <form onSubmit={handleSaveStyle} className="space-y-2">
                  <textarea
                    rows={3}
                    value={styleDraft}
                    onChange={(e) => setStyleDraft(e.target.value)}
                    placeholder="e.g. Rich editorial storybook illustration in warm gouache and fine ink linework, golden atmospheric lighting, vintage 1920s palette."
                    className="w-full rounded-xl border border-[#d9ceb9] bg-white p-2.5 text-xs text-[#1f1b16] focus:outline-none focus:ring-1 focus:ring-amber-600"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingStyle(false)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium text-[#6a5e4e] hover:bg-[#f2ebde] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingStyle}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#1f1b16] text-white text-xs font-semibold hover:bg-amber-900 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      <span>Save Style</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-[#e6dccb] bg-[#f7f3eb] p-3 text-xs text-[#3d342a] leading-relaxed">
                  {artStyle ? (
                    artStyle
                  ) : (
                    <span className="text-[#8a7d6a] italic">
                      Automatically locked on your first illustration (or click
                      Define to set one now).
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Character Profiles Section */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#786b59]">
                  <Users className="w-3.5 h-3.5 text-amber-700" />
                  Character Profiles ({characters.length})
                </span>
                {editingCharacterId !== "new" && (
                  <button
                    type="button"
                    onClick={handleStartNewCharacter}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f3ece0] hover:bg-[#e8decb] text-xs font-semibold text-[#1f1b16] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-800" />
                    <span>Add</span>
                  </button>
                )}
              </div>

              {editingCharacterId === "new" && (
                <form
                  onSubmit={handleSaveCharacterSubmit}
                  className="rounded-xl border border-amber-300 bg-amber-50/50 p-3 space-y-2.5"
                >
                  <input
                    type="text"
                    required
                    value={charNameDraft}
                    onChange={(e) => setCharNameDraft(e.target.value)}
                    placeholder="Character name (e.g. Meera)"
                    className="w-full rounded-lg border border-[#d9ceb9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1f1b16] focus:outline-none focus:ring-1 focus:ring-amber-600"
                  />
                  <textarea
                    required
                    rows={3}
                    value={charProfileDraft}
                    onChange={(e) => setCharProfileDraft(e.target.value)}
                    placeholder="Permanent physical traits only (no outfits): age, build, skin tone, face shape, eyes, hairstyle, dimples, glasses..."
                    className="w-full rounded-lg border border-[#d9ceb9] bg-white p-2.5 text-xs text-[#1f1b16] focus:outline-none focus:ring-1 focus:ring-amber-600"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCharacterId(null)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium text-[#6a5e4e] hover:bg-[#f2ebde] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingChar}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#1f1b16] text-white text-xs font-semibold hover:bg-amber-900 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      <span>Save Character</span>
                    </button>
                  </div>
                </form>
              )}

              {characters.length === 0 && editingCharacterId !== "new" ? (
                <div className="rounded-xl border border-[#e6dccb] bg-white p-6 text-center text-xs text-[#786b59]">
                  Characters discovered in your highlighted passages will appear
                  here automatically.
                </div>
              ) : (
                <div className="space-y-2">
                  {characters.map((char) =>
                    editingCharacterId === char.id ? (
                      <form
                        key={char.id}
                        onSubmit={handleSaveCharacterSubmit}
                        className="rounded-xl border border-amber-300 bg-amber-50/50 p-3 space-y-2.5"
                      >
                        <input
                          type="text"
                          required
                          value={charNameDraft}
                          onChange={(e) => setCharNameDraft(e.target.value)}
                          className="w-full rounded-lg border border-[#d9ceb9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1f1b16] focus:outline-none focus:ring-1 focus:ring-amber-600"
                        />
                        <textarea
                          required
                          rows={3}
                          value={charProfileDraft}
                          onChange={(e) => setCharProfileDraft(e.target.value)}
                          className="w-full rounded-lg border border-[#d9ceb9] bg-white p-2.5 text-xs text-[#1f1b16] focus:outline-none focus:ring-1 focus:ring-amber-600"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCharacterId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs font-medium text-[#6a5e4e] hover:bg-[#f2ebde] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingChar}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#1f1b16] text-white text-xs font-semibold hover:bg-amber-900 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div
                        key={char.id}
                        className="rounded-xl border border-[#e6dccb] bg-white p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-serif text-sm font-semibold text-[#1f1b16]">
                            {char.name}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditCharacter(char)}
                              className="p-1 rounded hover:bg-[#f2ebde] text-[#786b59] hover:text-[#1f1b16] cursor-pointer"
                              title="Edit character visual profile"
                              aria-label={`Edit ${char.name}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {typeof char.id === "number" && (
                              <button
                                type="button"
                                onClick={() => onDeleteCharacter(char.id!)}
                                className="p-1 rounded hover:bg-red-50 text-[#786b59] hover:text-red-700 cursor-pointer"
                                title="Remove character profile"
                                aria-label={`Delete ${char.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[#4e4336] leading-relaxed">
                          {char.visualProfile}
                        </p>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === "gallery" ? (
          sortedGallery.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-12 text-[#786b59]">
              <BookImage className="w-10 h-10 text-amber-700/40 mb-3" />
              <p className="text-sm font-semibold text-[#3d342a] mb-1">
                No illustrations yet
              </p>
              <p className="text-xs leading-relaxed">
                Highlight any passage in the PDF and click{" "}
                <span className="font-semibold text-[#1f1b16]">Visualise</span>{" "}
                to build your illustrated edition.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedGallery.map((ill) => (
                <GalleryThumb
                  key={ill.id}
                  illustration={ill}
                  isActive={activeIllustration?.id === ill.id}
                  onClick={() => {
                    onJumpToPage(ill.pageNumber);
                    onSelectIllustration(ill);
                    setActiveTab("active");
                  }}
                />
              ))}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {/* Pipeline Progress Banner */}
            {generationStage !== "idle" && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-700 shrink-0" />
                  <span className="text-sm font-semibold text-[#1f1b16]">
                    {generationStage === "context"
                      ? "Gathering book context..."
                      : "Painting illustration..."}
                  </span>
                </div>

                {/* Two-step progress indicators */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        generationStage === "context"
                          ? "bg-amber-600 animate-pulse"
                          : "bg-emerald-600"
                      }`}
                    />
                    <span
                      className={
                        generationStage === "context"
                          ? "font-semibold text-amber-900"
                          : "text-emerald-800 font-medium"
                      }
                    >
                      1. Gathering book context...
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        generationStage === "painting"
                          ? "bg-amber-600 animate-pulse"
                          : "bg-[#d5cab6]"
                      }`}
                    />
                    <span
                      className={
                        generationStage === "painting"
                          ? "font-semibold text-amber-900"
                          : "text-[#8a7d6a]"
                      }
                    >
                      2. Painting illustration...
                    </span>
                  </div>
                </div>

                {pendingQuote && (
                  <blockquote className="text-xs font-serif italic text-[#4e4336] border-l-2 border-amber-400 pl-3 line-clamp-4">
                    &ldquo;{pendingQuote}&rdquo;
                  </blockquote>
                )}
              </div>
            )}

            {/* Error Alert */}
            {generationError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 space-y-1">
                <p className="font-semibold">Illustration failed</p>
                <p className="leading-relaxed">{generationError}</p>
              </div>
            )}

            {/* Active Illustration View */}
            {activeIllustration && activeImageUrl ? (
              <div className="space-y-4">
                <div className="relative rounded-2xl overflow-hidden border border-[#e2d8c5] bg-[#f4ede0] shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeImageUrl}
                    alt={`Illustration for page ${activeIllustration.pageNumber}`}
                    className={`w-full h-auto block transition-opacity ${
                      isRegenerating ? "opacity-50" : "opacity-100"
                    }`}
                  />
                  {isRegenerating && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/20 backdrop-blur-[1px] text-white gap-2">
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <span className="text-xs font-semibold">
                        Painting a fresh illustration...
                      </span>
                    </div>
                  )}
                </div>

                {/* Metadata & Provider Badges */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onJumpToPage(activeIllustration.pageNumber)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 hover:underline cursor-pointer"
                  >
                    Page {activeIllustration.pageNumber}
                  </button>

                  <div className="flex items-center gap-1.5">
                    {characters.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("characters")}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#f3ece0] text-[#5c5143] hover:bg-[#e8decb] cursor-pointer"
                        title="View locked character profiles"
                      >
                        <Users className="w-3 h-3 text-amber-700" />
                        <span>{characters.length} locked</span>
                      </button>
                    )}

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        activeIllustration.imageProvider === "gemini"
                          ? "bg-sky-50 text-sky-800 border-sky-200"
                          : "bg-emerald-50 text-emerald-800 border-emerald-200"
                      }`}
                      title={`Prompt: ${formatProviderLabel(activeIllustration.textProvider)} • Image: ${formatProviderLabel(activeIllustration.imageProvider)}`}
                    >
                      <Sparkles className="w-3 h-3" />
                      {formatProviderLabel(activeIllustration.imageProvider)}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1f1b16] hover:bg-[#362f26] text-[#fffdf9] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PNG</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRegenerating || generationStage !== "idle"}
                    onClick={() => onRegenerate(activeIllustration)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#d9ceb9] bg-[#f7f3eb] hover:bg-[#efe6d5] text-[#2f271f] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    title="Generate a new illustration for this passage (uses updated Character Bible if edited)"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isRegenerating ? "animate-spin" : ""}`}
                    />
                    <span>Regenerate</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRegenerating || generationStage !== "idle"}
                    onClick={() => onDelete(activeIllustration)}
                    className="p-2 rounded-xl border border-[#e6dccb] hover:border-red-300 hover:bg-red-50 text-[#786b59] hover:text-red-700 transition-colors cursor-pointer disabled:opacity-50"
                    title="Remove highlight and illustration"
                    aria-label="Delete illustration"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Highlighted Quote */}
                <div className="rounded-xl bg-[#f7f3eb] border border-[#e6dccb] p-3.5 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#786b59]">
                    Highlighted Passage
                  </p>
                  <blockquote className="font-serif italic text-sm text-[#2a241d] leading-relaxed">
                    &ldquo;{activeIllustration.selectedText}&rdquo;
                  </blockquote>
                </div>

                {/* Context Summary & Collapsible Art Prompt */}
                {activeIllustration.contextSummary && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#786b59]">
                      Scene Context
                    </p>
                    <p className="text-xs text-[#4e4336] leading-relaxed">
                      {activeIllustration.contextSummary}
                    </p>
                  </div>
                )}

                <div>
                  <button
                    type="button"
                    onClick={() => setShowPrompt((prev) => !prev)}
                    className="text-xs font-medium text-amber-800 hover:underline cursor-pointer"
                  >
                    {showPrompt ? "Hide art prompt" : "Inspect art prompt"}
                  </button>
                  {showPrompt && (
                    <p className="mt-2 p-3 rounded-xl bg-[#f4ede0] text-[11px] text-[#4e4336] leading-relaxed font-mono">
                      {activeIllustration.imagePrompt}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              generationStage === "idle" && (
                <div className="py-12 px-4 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100/80 text-amber-800 flex items-center justify-center mx-auto">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <h2 className="font-serif text-lg font-semibold text-[#1f1b16]">
                    Bring a passage to life
                  </h2>
                  <p className="text-xs text-[#6a5e4e] leading-relaxed max-w-[260px] mx-auto">
                    Highlight any lines of text on the page and click{" "}
                    <span className="font-semibold text-[#1f1b16]">
                      Visualise
                    </span>{" "}
                    to paint a storybook illustration saved locally in your
                    browser.
                  </p>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
