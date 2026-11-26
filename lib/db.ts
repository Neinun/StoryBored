import Dexie, { type EntityTable } from "dexie";

export type AiProvider = "gemini" | "openai";

/**
 * Normalized bounding rectangle expressed as percentages (0 to 100)
 * of the PDF page's rendered width and height so overlays survive zooming.
 */
export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BookRecord {
  id?: number;
  title: string;
  author: string;
  pdfBlob: Blob;
  totalPages: number;
  lastPage: number;
  artStyle?: string;
  createdAt: number;
}

export interface CharacterRecord {
  id?: number;
  bookId: number;
  name: string;
  visualProfile: string;
  createdAt: number;
  updatedAt: number;
}

export interface IllustrationRecord {
  id?: number;
  bookId: number;
  pageNumber: number;
  selectedText: string;
  rects: NormalizedRect[];
  imagePrompt: string;
  contextSummary: string;
  imageBlob: Blob;
  textProvider: AiProvider;
  imageProvider: AiProvider;
  createdAt: number;
}

export interface BookWithCount extends BookRecord {
  id: number;
  illustrationCount: number;
}

class VisualiserDatabase extends Dexie {
  books!: EntityTable<BookRecord, "id">;
  illustrations!: EntityTable<IllustrationRecord, "id">;
  characters!: EntityTable<CharacterRecord, "id">;

  constructor() {
    super("IllustratedBookReaderDB");
    this.version(1).stores({
      books: "++id, title, createdAt",
      illustrations: "++id, bookId, pageNumber, [bookId+pageNumber], createdAt",
    });
    this.version(2).stores({
      books: "++id, title, createdAt",
      illustrations: "++id, bookId, pageNumber, [bookId+pageNumber], createdAt",
      characters: "++id, bookId, name, createdAt",
    });
  }
}

export const db = new VisualiserDatabase();

export async function addBook(
  book: Omit<BookRecord, "id" | "createdAt">
): Promise<number> {
  const id = await db.books.add({
    ...book,
    createdAt: Date.now(),
  });
  if (typeof id !== "number") {
    throw new Error("Failed to insert book into IndexedDB");
  }
  return id;
}

export async function getBook(bookId: number): Promise<BookRecord | undefined> {
  return db.books.get(bookId);
}

export async function getAllBooksWithCounts(): Promise<BookWithCount[]> {
  const [books, illustrations] = await Promise.all([
    db.books.orderBy("createdAt").reverse().toArray(),
    db.illustrations.toArray(),
  ]);

  const counts = new Map<number, number>();
  for (const ill of illustrations) {
    counts.set(ill.bookId, (counts.get(ill.bookId) ?? 0) + 1);
  }

  return books
    .filter((b): b is BookRecord & { id: number } => typeof b.id === "number")
    .map((book) => ({
      ...book,
      illustrationCount: counts.get(book.id) ?? 0,
    }));
}

export async function updateBookLastPage(
  bookId: number,
  lastPage: number
): Promise<void> {
  await db.books.update(bookId, { lastPage });
}

export async function updateBookArtStyle(
  bookId: number,
  artStyle: string
): Promise<void> {
  await db.books.update(bookId, { artStyle });
}

export async function deleteBook(bookId: number): Promise<void> {
  await db.transaction(
    "rw",
    db.books,
    db.illustrations,
    db.characters,
    async () => {
      await db.illustrations.where("bookId").equals(bookId).delete();
      await db.characters.where("bookId").equals(bookId).delete();
      await db.books.delete(bookId);
    }
  );
}

export async function addIllustration(
  illustration: Omit<IllustrationRecord, "id" | "createdAt">
): Promise<number> {
  const id = await db.illustrations.add({
    ...illustration,
    createdAt: Date.now(),
  });
  if (typeof id !== "number") {
    throw new Error("Failed to insert illustration into IndexedDB");
  }
  return id;
}

export async function getIllustrationsForBook(
  bookId: number
): Promise<IllustrationRecord[]> {
  return db.illustrations
    .where("bookId")
    .equals(bookId)
    .sortBy("pageNumber");
}

export async function getIllustrationsForPage(
  bookId: number,
  pageNumber: number
): Promise<IllustrationRecord[]> {
  return db.illustrations
    .where("[bookId+pageNumber]")
    .equals([bookId, pageNumber])
    .toArray();
}

export async function updateIllustrationImage(
  id: number,
  updates: {
    imageBlob: Blob;
    imageProvider: AiProvider;
    imagePrompt?: string;
    contextSummary?: string;
    textProvider?: AiProvider;
  }
): Promise<void> {
  await db.illustrations.update(id, updates);
}

export async function deleteIllustration(id: number): Promise<void> {
  await db.illustrations.delete(id);
}

export async function getCharactersForBook(
  bookId: number
): Promise<CharacterRecord[]> {
  return db.characters.where("bookId").equals(bookId).sortBy("createdAt");
}

export async function upsertBookCharacters(
  bookId: number,
  updates: Array<{ name: string; visualProfile: string }>
): Promise<CharacterRecord[]> {
  if (updates.length === 0) {
    return getCharactersForBook(bookId);
  }

  await db.transaction("rw", db.characters, async () => {
    const existing = await db.characters
      .where("bookId")
      .equals(bookId)
      .toArray();
    const byLowerName = new Map(
      existing.map((c) => [c.name.trim().toLowerCase(), c])
    );
    const now = Date.now();

    for (const item of updates) {
      const cleanName = item.name.trim();
      const cleanProfile = item.visualProfile.trim();
      if (!cleanName || !cleanProfile) continue;

      const match = byLowerName.get(cleanName.toLowerCase());
      if (match && typeof match.id === "number") {
        // Only fill or update if profile didn't exist; keep user-locked traits intact
        if (!match.visualProfile.trim()) {
          await db.characters.update(match.id, {
            visualProfile: cleanProfile,
            updatedAt: now,
          });
        }
      } else {
        const newId = await db.characters.add({
          bookId,
          name: cleanName,
          visualProfile: cleanProfile,
          createdAt: now,
          updatedAt: now,
        });
        byLowerName.set(cleanName.toLowerCase(), {
          id: typeof newId === "number" ? newId : undefined,
          bookId,
          name: cleanName,
          visualProfile: cleanProfile,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  });

  return getCharactersForBook(bookId);
}

export async function saveCharacter(
  bookId: number,
  character: { id?: number; name: string; visualProfile: string }
): Promise<CharacterRecord[]> {
  const now = Date.now();
  const cleanName = character.name.trim();
  const cleanProfile = character.visualProfile.trim();
  if (!cleanName || !cleanProfile) {
    return getCharactersForBook(bookId);
  }

  if (typeof character.id === "number") {
    await db.characters.update(character.id, {
      name: cleanName,
      visualProfile: cleanProfile,
      updatedAt: now,
    });
  } else {
    await db.characters.add({
      bookId,
      name: cleanName,
      visualProfile: cleanProfile,
      createdAt: now,
      updatedAt: now,
    });
  }

  return getCharactersForBook(bookId);
}

export async function deleteCharacter(characterId: number): Promise<void> {
  await db.characters.delete(characterId);
}
