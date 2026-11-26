"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { BookRecord, IllustrationRecord, NormalizedRect } from "@/lib/db";
import { extractSurroundingText, getPdfJs, loadPdfDocument } from "@/lib/pdf";

export interface VisualiseSelectionPayload {
  pageNumber: number;
  selectedText: string;
  rects: NormalizedRect[];
  surroundingText: string;
}

interface PdfReaderProps {
  book: BookRecord;
  illustrations: IllustrationRecord[];
  currentPage: number;
  onPageChange: (page: number) => void;
  onSelectIllustration: (illustration: IllustrationRecord) => void;
  activeIllustrationId: number | null;
  onVisualiseSelection: (payload: VisualiseSelectionPayload) => void;
  isGenerating: boolean;
  panelOpen: boolean;
  onTogglePanel: () => void;
}

interface SelectionPopover {
  page: number;
  text: string;
  rects: NormalizedRect[];
  topPct: number;
  leftPct: number;
}

function mergeLineRects(rects: NormalizedRect[]): NormalizedRect[] {
  if (rects.length <= 1) return rects;
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: NormalizedRect[] = [];

  for (const rect of sorted) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.y - rect.y) < 0.8 &&
      Math.abs(prev.h - rect.h) < 1.2 &&
      rect.x <= prev.x + prev.w + 1.2
    ) {
      const right = Math.max(prev.x + prev.w, rect.x + rect.w);
      const bottom = Math.max(prev.y + prev.h, rect.y + rect.h);
      prev.x = Math.min(prev.x, rect.x);
      prev.y = Math.min(prev.y, rect.y);
      prev.w = right - prev.x;
      prev.h = bottom - prev.y;
    } else {
      merged.push({ ...rect });
    }
  }
  return merged;
}

export default function PdfReader({
  book,
  illustrations,
  currentPage,
  onPageChange,
  onSelectIllustration,
  activeIllustrationId,
  onVisualiseSelection,
  isGenerating,
  panelOpen,
  onTogglePanel,
}: PdfReaderProps) {
  const [docState, setDocState] = useState<{
    blob: Blob;
    doc: PDFDocumentProxy | null;
    error: string | null;
  } | null>(null);
  const [pageRendering, setPageRendering] = useState(false);
  const [scale, setScale] = useState(1.25);
  const [editingPageInput, setEditingPageInput] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: 680,
    height: 920,
  });
  const [selectionPopover, setSelectionPopover] =
    useState<SelectionPopover | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const isCurrentBlobLoaded = docState?.blob === book.pdfBlob;
  const pdfDoc = isCurrentBlobLoaded ? docState.doc : null;
  const docError = isCurrentBlobLoaded ? docState.error : null;
  const docLoading = !isCurrentBlobLoaded;
  const pageInput = editingPageInput ?? String(currentPage);
  const visiblePopover =
    selectionPopover && selectionPopover.page === currentPage
      ? selectionPopover
      : null;

  // Load PDF document from local IndexedDB Blob
  useEffect(() => {
    let cancelled = false;
    let destroyTask: (() => Promise<void>) | null = null;

    loadPdfDocument(book.pdfBlob)
      .then(({ doc, destroy }) => {
        if (cancelled) {
          void destroy();
          return;
        }
        destroyTask = destroy;
        setDocState({ blob: book.pdfBlob, doc, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load PDF from IndexedDB:", err);
        setDocState({
          blob: book.pdfBlob,
          doc: null,
          error: "Could not open this PDF file from local browser storage.",
        });
      });

    return () => {
      cancelled = true;
      if (destroyTask) {
        void destroyTask();
      }
    };
  }, [book.pdfBlob]);

  // Render active PDF page + selectable text layer
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;

    async function renderCurrentPage() {
      if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore cancellation race
        }
        renderTaskRef.current = null;
      }

      try {
        await Promise.resolve();
        if (cancelled) return;
        setPageRendering(true);
        setSelectionPopover(null);
        const pdfjs = await getPdfJs();
        const safePage = Math.max(1, Math.min(currentPage, pdfDoc.numPages));
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const canvas = canvasRef.current;
        const textLayerDiv = textLayerRef.current;
        if (!canvas || !textLayerDiv) return;

        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        setPageSize({ width: viewport.width, height: viewport.height });

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        const renderTask = page.render({
          canvasContext: context,
          canvas,
          viewport,
        });
        renderTaskRef.current = renderTask;

        await renderTask.promise;
        if (cancelled) return;

        textLayerDiv.innerHTML = "";
        textLayerDiv.style.width = `${viewport.width}px`;
        textLayerDiv.style.height = `${viewport.height}px`;
        pdfjs.setLayerDimensions(textLayerDiv, viewport);

        const textContent = await page.getTextContent();
        if (cancelled) return;

        const textLayer = new pdfjs.TextLayer({
          textContentSource: textContent,
          container: textLayerDiv,
          viewport,
        });
        await textLayer.render();
      } catch (err) {
        if (
          err instanceof Error &&
          err.name === "RenderingCancelledException"
        ) {
          return;
        }
        console.error("Failed to render PDF page:", err);
      } finally {
        if (!cancelled) {
          setPageRendering(false);
        }
      }
    }

    void renderCurrentPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, currentPage, scale]);

  // Keyboard arrow navigation
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && currentPage > 1) {
        onPageChange(currentPage - 1);
      } else if (e.key === "ArrowRight" && currentPage < book.totalPages) {
        onPageChange(currentPage + 1);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentPage, book.totalPages, onPageChange]);

  const readCurrentSelection = useCallback(() => {
    const selection = window.getSelection();
    const pageEl = pageContainerRef.current;
    const textLayerEl = textLayerRef.current;

    if (!selection || selection.isCollapsed || !pageEl || !textLayerEl) {
      setSelectionPopover(null);
      return;
    }

    const rawText = selection.toString().replace(/\s+/g, " ").trim();
    if (rawText.length < 3) {
      setSelectionPopover(null);
      return;
    }

    const range = selection.getRangeAt(0);
    if (
      !textLayerEl.contains(range.commonAncestorContainer) &&
      !textLayerEl.contains(range.startContainer)
    ) {
      setSelectionPopover(null);
      return;
    }

    const pageBox = pageEl.getBoundingClientRect();
    if (pageBox.width <= 0 || pageBox.height <= 0) return;

    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 1.5 && r.height > 2
    );

    if (clientRects.length === 0) {
      setSelectionPopover(null);
      return;
    }

    const normalized: NormalizedRect[] = clientRects.map((r) => ({
      x: Math.max(0, Math.min(100, ((r.left - pageBox.left) / pageBox.width) * 100)),
      y: Math.max(0, Math.min(100, ((r.top - pageBox.top) / pageBox.height) * 100)),
      w: Math.max(
        0.5,
        Math.min(100, (r.width / pageBox.width) * 100)
      ),
      h: Math.max(
        0.5,
        Math.min(100, (r.height / pageBox.height) * 100)
      ),
    }));

    const merged = mergeLineRects(normalized);
    const first = merged[0];
    const centerLeft = Math.max(
      12,
      Math.min(88, first.x + first.w / 2)
    );
    const topPct = Math.max(2, first.y);

    setSelectionPopover({
      page: currentPage,
      text: rawText,
      rects: merged,
      topPct,
      leftPct: centerLeft,
    });
  }, [currentPage]);

  const handleVisualiseClick = async () => {
    if (!visiblePopover || !pdfDoc || isGenerating) return;
    const { text, rects } = visiblePopover;
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();

    const surroundingText = await extractSurroundingText(pdfDoc, currentPage);
    onVisualiseSelection({
      pageNumber: currentPage,
      selectedText: text,
      rects,
      surroundingText,
    });
  };

  const handlePageInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput, 10);
    setEditingPageInput(null);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(1, Math.min(book.totalPages, parsed));
      onPageChange(clamped);
    }
  };

  const pageIllustrations = illustrations.filter(
    (ill) => ill.pageNumber === currentPage
  );

  return (
    <div className="flex flex-col flex-1 min-w-0 h-full bg-[#ede6d8]">
      {/* Top Reader Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#fffdf9] border-b border-[#e2d8c5] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-medium text-[#5c5143] hover:text-[#1f1b16] hover:bg-[#f2ebde] transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Library</span>
          </Link>
          <div className="h-4 w-px bg-[#e2d8c5] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-serif text-base font-semibold text-[#1f1b16] truncate max-w-[200px] sm:max-w-[320px]">
              {book.title}
            </h1>
            <p className="text-xs text-[#786b59] truncate max-w-[200px] sm:max-w-[320px]">
              {book.author}
            </p>
          </div>
        </div>

        {/* Page Navigation & Zoom */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1 bg-[#f7f3eb] border border-[#e2d8c5] rounded-lg px-1.5 py-1">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              className="p-1 rounded hover:bg-[#e8decb] disabled:opacity-35 disabled:pointer-events-none text-[#3d342a]"
              title="Previous page"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <form
              onSubmit={handlePageInputSubmit}
              className="flex items-center gap-1 px-1 text-xs font-medium text-[#4e4336]"
            >
              <input
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setEditingPageInput(e.target.value)}
                onBlur={handlePageInputSubmit}
                aria-label="Current page number"
                className="w-10 text-center bg-white border border-[#d9ceb9] rounded px-1 py-0.5 text-xs font-semibold text-[#1f1b16] focus:outline-none focus:ring-1 focus:ring-amber-600"
              />
              <span className="text-[#786b59]">/ {book.totalPages}</span>
            </form>

            <button
              type="button"
              onClick={() =>
                onPageChange(Math.min(book.totalPages, currentPage + 1))
              }
              disabled={currentPage >= book.totalPages}
              className="p-1 rounded hover:bg-[#e8decb] disabled:opacity-35 disabled:pointer-events-none text-[#3d342a]"
              title="Next page"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1 bg-[#f7f3eb] border border-[#e2d8c5] rounded-lg px-1.5 py-1">
            <button
              type="button"
              onClick={() =>
                setScale((s) => Math.max(0.75, Number((s - 0.15).toFixed(2))))
              }
              disabled={scale <= 0.75}
              className="p-1 rounded hover:bg-[#e8decb] disabled:opacity-35 text-[#3d342a]"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setScale(1.25)}
              className="px-1.5 text-xs font-medium text-[#4e4336] hover:text-[#1f1b16] min-w-[44px] text-center"
              title="Reset zoom"
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              onClick={() =>
                setScale((s) => Math.min(2.25, Number((s + 0.15).toFixed(2))))
              }
              disabled={scale >= 2.25}
              className="p-1 rounded hover:bg-[#e8decb] disabled:opacity-35 text-[#3d342a]"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onTogglePanel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#d9ceb9] bg-[#f7f3eb] hover:bg-[#efe6d5] text-[#2f271f] transition-colors"
            title={panelOpen ? "Collapse illustration panel" : "Open illustration panel"}
          >
            {panelOpen ? (
              <PanelRightClose className="w-4 h-4 text-amber-700" />
            ) : (
              <PanelRightOpen className="w-4 h-4 text-amber-700" />
            )}
            <span className="hidden sm:inline">Illustrations</span>
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-amber-700/15 text-amber-900 text-[11px] font-bold">
              {illustrations.length}
            </span>
          </button>
        </div>
      </header>

      {/* Main Scrollable PDF Canvas Area */}
      <div
        className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start"
        onMouseUp={() => setTimeout(readCurrentSelection, 10)}
        onKeyUp={() => setTimeout(readCurrentSelection, 10)}
      >
        {docLoading ? (
          <div className="my-auto flex flex-col items-center gap-3 text-[#6a5e4e]">
            <Loader2 className="w-7 h-7 animate-spin text-amber-700" />
            <p className="text-sm font-medium">Opening book pages...</p>
          </div>
        ) : docError ? (
          <div className="my-auto max-w-md bg-[#fffdf9] border border-red-200 rounded-2xl p-6 text-center shadow-sm">
            <p className="text-sm font-semibold text-red-700">{docError}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div
              ref={pageContainerRef}
              className="relative bg-white shadow-[0_12px_40px_rgba(31,27,22,0.12)] ring-1 ring-black/5 select-text"
              style={
                {
                  width: `${pageSize.width}px`,
                  height: `${pageSize.height}px`,
                  "--total-scale-factor": scale,
                  "--scale-round-x": "1px",
                  "--scale-round-y": "1px",
                } as React.CSSProperties
              }
            >
              <canvas ref={canvasRef} className="block" />

              {/* Selectable PDF.js Text Layer */}
              <div ref={textLayerRef} className="textLayer" />

              {/* Persistent Clickable Highlights (Hyperlink Behaviour) */}
              <div className="absolute inset-0 pointer-events-none z-10">
                {pageIllustrations.map((ill) => {
                  const isActive = activeIllustrationId === ill.id;
                  return ill.rects.map((rect, idx) => (
                    <button
                      key={`${ill.id ?? "ill"}-${idx}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectIllustration(ill);
                      }}
                      title="Click to view illustration"
                      aria-label={`View illustration for passage: ${ill.selectedText.slice(0, 80)}`}
                      style={{
                        left: `${rect.x}%`,
                        top: `${rect.y}%`,
                        width: `${rect.w}%`,
                        height: `${rect.h}%`,
                      }}
                      className={`pointer-events-auto absolute cursor-pointer rounded-[2px] transition-all duration-150 ${
                        isActive
                          ? "bg-amber-400/35 border-b-2 border-amber-700 ring-2 ring-amber-600/50"
                          : "bg-amber-300/25 hover:bg-amber-400/35 border-b-2 border-amber-600/70"
                      }`}
                    />
                  ));
                })}
              </div>

              {/* Floating "Visualise" Button Above Selection */}
              {visiblePopover && (
                <div
                  style={{
                    left: `${visiblePopover.leftPct}%`,
                    top: `${visiblePopover.topPct}%`,
                  }}
                  className="absolute z-30 -translate-x-1/2 -translate-y-full pb-2"
                >
                  <button
                    type="button"
                    disabled={isGenerating}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleVisualiseClick}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1f1b16] hover:bg-amber-800 text-[#fffdf9] text-xs font-semibold shadow-lg ring-1 ring-white/20 transition-all cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isGenerating ? "Visualising..." : "Visualise"}</span>
                  </button>
                </div>
              )}

              {pageRendering && (
                <div className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/90 text-[#6a5e4e] text-xs shadow-sm border border-[#e2d8c5]">
                  <Loader2 className="w-3 h-3 animate-spin text-amber-700" />
                  <span>Rendering</span>
                </div>
              )}
            </div>

            <p className="text-xs text-[#786b59] pb-4">
              Tip: Select any passage on the page to reveal the{" "}
              <span className="font-semibold text-[#4e4336]">Visualise</span>{" "}
              button, or click any amber highlight to view its saved illustration.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
