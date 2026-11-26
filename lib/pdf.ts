import type { PDFDocumentProxy } from "pdfjs-dist";

let pdfJsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

/**
 * Lazily imports pdfjs-dist on the client and configures the local worker.
 */
export async function getPdfJs() {
  if (typeof window === "undefined") {
    throw new Error("pdfjs-dist can only be loaded in the browser");
  }
  if (!pdfJsPromise) {
    pdfJsPromise = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return pdfjs;
    });
  }
  return pdfJsPromise;
}

function formatFallbackTitle(filename: string): string {
  return (
    filename
      .replace(/\.pdf$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Untitled Book"
  );
}

export async function parsePdfMetadata(file: File): Promise<{
  title: string;
  author: string;
  totalPages: number;
}> {
  const pdfjs = await getPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;

  try {
    const metadata = await pdf.getMetadata().catch(() => null);
    const info = (metadata?.info ?? {}) as Record<string, unknown>;

    const rawTitle =
      typeof info.Title === "string" ? info.Title.trim() : "";
    const rawAuthor =
      typeof info.Author === "string" ? info.Author.trim() : "";

    return {
      title: rawTitle || formatFallbackTitle(file.name),
      author: rawAuthor || "Unknown Author",
      totalPages: pdf.numPages,
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function loadPdfDocument(blob: Blob): Promise<{
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}> {
  const pdfjs = await getPdfJs();
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  return {
    doc,
    destroy: () => loadingTask.destroy(),
  };
}

/**
 * Extracts ~6,000 chars of text surrounding `pageNumber` on the client
 * so we provide rich scene context without ever sending the full PDF.
 */
export async function extractSurroundingText(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  maxChars = 6000
): Promise<string> {
  const startPage = Math.max(1, pageNumber - 1);
  const endPage = Math.min(pdfDoc.numPages, pageNumber + 1);
  const chunks: string[] = [];

  for (let p = startPage; p <= endPage; p += 1) {
    const page = await pdfDoc.getPage(p);
    const textContent = await page.getTextContent();
    const rawPageText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (!rawPageText) continue;

    // Keep the tail of the previous page, full current page (capped), and head of next page
    const pageText =
      p < pageNumber
        ? rawPageText.slice(-1500)
        : p > pageNumber
          ? rawPageText.slice(0, 1200)
          : rawPageText.slice(0, 3500);

    chunks.push(`[Page ${p}]\n${pageText}`);
  }

  return chunks.join("\n\n").slice(0, maxChars);
}

export function base64ToBlob(base64: string, mimeType = "image/png"): Blob {
  const cleanBase64 = base64.includes(",") ? base64.split(",")[1] : base64;
  const binaryString = atob(cleanBase64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
