"use client";

import { useEffect, useState } from "react";

/**
 * Safely converts a Blob to an object URL and revokes it on unmount or change.
 */
export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    if (!blob) return;

    let cancelled = false;
    const objectUrl = URL.createObjectURL(blob);

    Promise.resolve().then(() => {
      if (!cancelled) {
        setEntry({ blob, url: objectUrl });
      }
    });

    return () => {
      cancelled = true;
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  return blob && entry?.blob === blob ? entry.url : null;
}
