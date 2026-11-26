# Storyframe — Illustrated PDF Book Reader

An interactive PDF book reader built with **Next.js (App Router), TypeScript, Tailwind CSS, `pdfjs-dist`, Dexie (IndexedDB), and OpenAI**. Upload any PDF book, highlight passages as you read, and generate storybook-style illustrations with a per-book Character & Style Bible—persisted locally in your browser.

## Features

- **Local-First Library (`IndexedDB`):** Books (`Blob`), reading progress, clickable highlight coordinates, generated illustrations (`Blob`), and character profiles stay in your browser—no login or external database required.
- **Interactive PDF Reader:** Client-side PDF canvas and selectable text layer via `pdfjs-dist` with zoom controls, keyboard/page navigation, and persistent normalized highlight overlays.
- **Two-Step AI Pipeline:**
  1. `POST /api/prepare-prompt` (`gpt-4o-mini`): Crafts a structured illustration prompt using ~1–2 pages of local context and your book's Character & Style Bible.
  2. `POST /api/generate-image` (`gpt-image-2.5-sunburst`): Paints the storybook illustration and returns base64 PNG data for local storage.
- **Character & Style Bible:** Automatically locks the book's art style and permanent physical traits of characters (excluding outfits so clothing adapts naturally per scene), editable inside the side panel.
- **Illustration Panel & Book Gallery:** View saved illustrations without extra API calls, download PNGs (`<book-title>-page-<N>.png`), regenerate scenes, and jump between illustrated pages.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and add your OpenAI API key:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   OPENAI_API_KEY=your_openai_api_key
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Deploying to Vercel

1. Import this repository in [vercel.com/new](https://vercel.com/new).
2. Add `OPENAI_API_KEY` in **Project Settings → Environment Variables**.
3. Set a monthly hard spending cap on your OpenAI account (recommended when hosting public endpoints without user login).
4. Deploy!
