"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  FileText,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  addBook,
  deleteBook,
  getAllBooksWithCounts,
  type BookWithCount,
} from "@/lib/db";
import { parsePdfMetadata } from "@/lib/pdf";

export default function LibraryPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [books, setBooks] = useState<BookWithCount[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAllBooksWithCounts()
      .then((list) => {
        if (!cancelled) {
          setBooks(list);
          setLoadingLibrary(false);
        }
      })
      .catch((err) => {
        console.error("Failed to load books from IndexedDB:", err);
        if (!cancelled) {
          setLoadingLibrary(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setUploadError("Please upload a valid .pdf book file.");
      return;
    }

    setUploading(true);
    setUploadError(null);

    try {
      const metadata = await parsePdfMetadata(file);
      const bookId = await addBook({
        title: metadata.title,
        author: metadata.author,
        pdfBlob: file,
        totalPages: metadata.totalPages,
        lastPage: 1,
      });
      router.push(`/read/${bookId}`);
    } catch (err) {
      console.error("Failed to process uploaded PDF:", err);
      setUploadError(
        err instanceof Error
          ? err.message
          : "Could not parse this PDF file. Please try another book."
      );
      setUploading(false);
    }
  };

  const handleDeleteBook = async (
    e: React.MouseEvent,
    bookId: number,
    title: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const confirmed = window.confirm(
      `Remove "${title}" and all its local illustrations from this browser?`
    );
    if (!confirmed) return;

    await deleteBook(bookId);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f3eb] text-[#1f1b16]">
      {/* Top Header */}
      <header className="border-b border-[#e2d8c5] bg-[#fffdf9]/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1f1b16] text-amber-300 flex items-center justify-center shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-serif text-lg font-bold tracking-tight leading-none">
                Storyframe
              </h1>
              <p className="text-xs text-[#786b59] mt-0.5">
                Illustrated PDF Book Reader
              </p>
            </div>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-[#f1eadb] text-[#5c5143] border border-[#e2d8c5]">
            Stored locally in your browser (IndexedDB)
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 py-8 sm:py-12 space-y-10">
        {/* Hero + Drag-and-Drop Upload Zone */}
        <section className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1f1b16]">
              Read any PDF. Paint every memorable passage.
            </h2>
            <p className="text-sm sm:text-base text-[#5c5143] leading-relaxed">
              Upload a PDF book, highlight any scene as you read, and click{" "}
              <span className="font-semibold text-[#1f1b16]">Visualise</span> to
              generate a storybook illustration. Your books, highlights, and
              artwork stay private in your browser&apos;s IndexedDB.
            </p>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (!uploading) fileInputRef.current?.click();
            }}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !uploading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              void handleFileUpload(file);
            }}
            className={`relative rounded-3xl border-2 border-dashed p-8 sm:p-10 text-center transition-all cursor-pointer ${
              isDragging
                ? "border-amber-600 bg-amber-50/80 scale-[1.01]"
                : "border-[#d4c8b2] bg-[#fffdf9] hover:border-amber-500 hover:bg-[#fffbf2]"
            } ${uploading ? "pointer-events-none opacity-80" : ""}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleFileUpload(file);
                e.target.value = "";
              }}
            />

            <div className="flex flex-col items-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-100/80 text-amber-800 flex items-center justify-center">
                {uploading ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : (
                  <UploadCloud className="w-7 h-7" />
                )}
              </div>

              <div className="space-y-1">
                <p className="text-base font-semibold text-[#1f1b16]">
                  {uploading
                    ? "Reading PDF metadata & saving locally..."
                    : "Upload PDF Book"}
                </p>
                <p className="text-xs sm:text-sm text-[#786b59]">
                  Drag and drop a `.pdf` file here, or click to choose from your
                  device. Never uploaded to any server.
                </p>
              </div>
            </div>
          </div>

          {uploadError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {uploadError}
            </div>
          )}
        </section>

        {/* Saved Library Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl font-semibold text-[#1f1b16]">
              Your Local Library
            </h3>
            {books.length > 0 && (
              <span className="text-xs font-medium text-[#786b59]">
                {books.length} {books.length === 1 ? "book" : "books"}
              </span>
            )}
          </div>

          {loadingLibrary ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#786b59]">
              <Loader2 className="w-4 h-4 animate-spin text-amber-700" />
              <span>Loading your books...</span>
            </div>
          ) : books.length === 0 ? (
            <div className="rounded-2xl border border-[#e2d8c5] bg-[#fffdf9] p-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-[#b5a792] mx-auto" />
              <p className="text-sm font-medium text-[#3d342a]">
                Your bookshelf is empty
              </p>
              <p className="text-xs text-[#786b59]">
                Drop a PDF novel, short story, or textbook above to get started.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {books.map((book) => (
                <Link
                  key={book.id}
                  href={`/read/${book.id}`}
                  className="group rounded-2xl border border-[#e2d8c5] bg-[#fffdf9] p-5 hover:border-amber-500 hover:shadow-md transition-all flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#f3ece0] text-amber-800 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <button
                        type="button"
                        onClick={(e) =>
                          handleDeleteBook(e, book.id, book.title)
                        }
                        className="p-1.5 rounded-lg text-[#9a8d7a] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Delete book from browser storage"
                        aria-label={`Delete ${book.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div>
                      <h4 className="font-serif text-lg font-semibold text-[#1f1b16] group-hover:text-amber-900 line-clamp-2 leading-snug">
                        {book.title}
                      </h4>
                      <p className="text-xs text-[#786b59] mt-1 truncate">
                        {book.author}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#efe7d8] flex items-center justify-between text-xs text-[#5c5143]">
                    <div className="flex items-center gap-3">
                      <span>
                        Page{" "}
                        <strong className="text-[#1f1b16]">
                          {book.lastPage}
                        </strong>{" "}
                        / {book.totalPages}
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                        <ImageIcon className="w-3.5 h-3.5" />
                        {book.illustrationCount}
                      </span>
                    </div>

                    <span className="font-semibold text-amber-800 group-hover:translate-x-0.5 transition-transform">
                      Read →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
