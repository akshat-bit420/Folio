<h1 align="center">Folio</h1>

<p align="center">
  <b>A private study desk for your PDFs.</b><br>
  Read like a book. Search inside it. Keep your highlights and notes in one place.<br>
  Everything stays in your browser, nothing is uploaded.
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white">
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white">
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white">
  <img alt="pdf.js 6" src="https://img.shields.io/badge/pdf.js-6-e8472b">
  <img alt="Local first" src="https://img.shields.io/badge/local--first-no%20server-2ea44f">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

<p align="center">
  <img src="docs/screenshots/search.png" alt="Folio reader with in-book search: matches are highlighted on the page" width="100%">
</p>

## Why Folio

Most PDF viewers show you a file. Folio is built for *studying* one: a book-style reader, search that shows you where the word is on the page, four colors of highlights, notes that stay next to the passage, and a Notebook that collects everything per book.

It has no account, no server and no tracking. Your PDFs and notes live in your browser's own storage.

## Features

**Read**
- Two-page book spread with a page-turn animation, or a single page
- Four reading themes: E-Ink Paper, Paper White, Midnight and Sepia
- Zoom that stays sharp, fit-to-screen, fullscreen
- Resume exactly where you stopped, with reading progress per book
- Document outline (table of contents) and bookmarks

**Search**
- `Ctrl` + `F` opens search inside the book
- Every match is listed with its page number and a snippet
- Matches are highlighted on the page, and the selected one stands out
- Works across the whole book, and tells you when a PDF is scanned and has no text to search

**Capture**
- Highlight in four colors (amber, sage, rose, sky)
- Add a note to any passage
- A side panel lists the highlights and notes of the book you are reading, and jumps to them

**Notebook**
- All highlights and notes grouped by chapter, per book
- Edit or delete from one place
- Export a book's notes as Markdown

**Library**
- Cover grid, "Continue reading" card, reading / unread / finished filters
- Drag and drop PDFs to import
- Backup and restore your whole library as one file, so clearing the browser does not mean losing it

## Screenshots

### Your shelf
<p align="center">
  <img src="docs/screenshots/library.png" alt="Folio library with generated covers and a Continue reading card" width="100%">
</p>

### Highlights and notes
<p align="center">
  <img src="docs/screenshots/highlights.png" alt="Four highlight colors and a note on a two-page spread" width="100%">
</p>

### Four themes
<p align="center">
  <img src="docs/screenshots/themes.png" alt="E-Ink Paper, Paper White, Midnight and Sepia themes" width="100%">
</p>

## Getting started

You need Node.js 20.19 or newer (22 recommended).

```bash
git clone https://github.com/akshat-bit420/Folio.git
cd Folio
npm install
npm run dev
```

Then open the address Vite prints (usually `http://localhost:5173`) and drop a PDF in.

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run oxlint |

## Keyboard

| Key | Action |
|---|---|
| `←` / `→` | Previous / next page |
| `Ctrl` + `F` | Search inside the open book |
| `Ctrl` + `K` | Search your library and notes |
| `Esc` | Close the open panel or dialog |

## Built with

React 19, TypeScript 6, Vite 8, [pdf.js](https://mozilla.github.io/pdf.js/) 6, IndexedDB, CSS Modules, oxlint. Fonts (Inter and Newsreader) are bundled, so the app makes no external requests.

## How it works

```
src/
  app/        shared app state (FolioContext)
  components/ header, theme picker, notebook entry, empty state
  library/    book cards, generated covers, PDF import
  pages/      Library, Notebook, Activity, Backup dialog
  reader/     the reader, search panel, overlays, notes panel
    pdf/      PdfEngine: rendering, text layer, outline, search
  storage/    IndexedDB access, backup and restore
  themes/     one CSS file per reading theme
```

- **Rendering.** `PdfEngine` renders each page to a canvas with pdf.js using double buffering, so a page never flashes blank while the next one is drawn, and puts a text layer on top for selection.
- **Highlights are percentages.** Highlight and search rectangles are stored as fractions of the page, so they stay aligned at any zoom level.
- **Search.** Page text is extracted one page at a time without blocking the screen, cached per book, and can be cancelled while you type.
- **Backup is merge-only.** Restoring a backup adds what is missing and keeps the newer version of anything that exists. It never clears your library.

## Privacy

Folio runs entirely in your browser. Your PDFs, highlights, notes and reading progress are stored in IndexedDB on your own device. There is no server, no account, no analytics and no network request for your data. The tradeoff: your library lives in that one browser, so use **Backup** before clearing site data or switching computers.

## Roadmap

- [x] Book-style reader with four themes
- [x] Highlights in four colors and notes
- [x] Notebook with Markdown export
- [x] Search inside a book, with matches shown on the page
- [x] Backup and restore
- [ ] Installable app that works offline (PWA)
- [ ] Remove books from the library and delete highlights from the page
- [ ] Flashcards and spaced repetition from your highlights
- [ ] Reading stats and streaks
- [ ] Optional on-device study assistant

## Contributing

Issues and pull requests are welcome. For a bigger change, open an issue first so we can talk about it. Please run `npm run lint` and `npm run build` before sending a PR.

## License

MIT. See [LICENSE](LICENSE).

---

<p align="center">Made by <a href="https://github.com/akshat-bit420">akshat-bit420</a>.</p>
