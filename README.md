<div align="center">

# Folio

**A private PDF reader that feels like a book.**
Read in a real two-page spread, mark up what matters, and pick up exactly where you left off.
Everything stays in your browser. No account, no upload, no server.

![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![pdf.js](https://img.shields.io/badge/pdf.js-6-e8590c)
![Local first](https://img.shields.io/badge/data-stays%20on%20your%20device-2e7d32)

<!-- Replace with a short screen recording of a page turn (docs/screenshots/page-turn.gif) -->
<img src="docs/screenshots/hero.png" alt="Folio reading a book in two-page spread" width="880">

</div>

---

## Why Folio

Most browser PDF viewers show a scrolling strip of pages. Folio shows a **book**: a hardcover shell, stacked page edges, a spine, and a page turn you can watch. It is built for people who read long PDFs (textbooks, notes, papers) and want a calm place to do it, without sending their files anywhere.

## Features

- **Library**: import PDFs from disk, covers are generated from the first page, and a "Continue reading" card takes you straight back to your page.
- **Two-page spread**: a physical book shell with a closed-book cover view, plus a classic single-page mode.
- **Real page turn**: a 3D sheet lifts and settles in about 700 ms. Reduced-motion users get instant navigation.
- **Reader island**: a floating control with previous/next, the page range ("34–35") in spread mode, an always-visible progress bar, and scroll-to-scrub over the page number for fast travel in long books.
- **Zoom** with cover-first auto-fit in spread mode.
- **Outline** driven by the PDF's own table of contents.
- **Highlights, annotations and bookmarks** anchored to the real text layer, so they stay put when you zoom.
- **Personal notes**: a simple notes page, separate from any book.
- **Three reading themes**: Kindle (warm e-ink), Dark, and Lamplight. Your theme, spread setting and reading position survive a reload.
- **Local first**: the library, files, covers, annotations and progress all live in IndexedDB. After the page loads there are no network calls.

## Screenshots

### The reader
<p align="center">
  <img src="docs/screenshots/hero.png" alt="Two-page spread reader" width="100%">
</p>

### Three themes
<p align="center">
  <img src="docs/screenshots/themes.png" alt="Kindle, Dark e-ink and Lamplight themes" width="100%">
</p>

### Highlights and notes
<p align="center">
  <img src="docs/screenshots/annotations.png" alt="Highlighting a passage and adding a note" width="100%">
</p>

## Getting started

You need Node.js 20 or newer.

```bash
git clone https://github.com/akshat-bit420/folio.git
cd folio
npm install
npm run dev
```

Open the URL Vite prints, import a PDF, and open **Two-page spread** from the reader's settings.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint with oxlint |

## Keyboard

| Key | Action |
| --- | --- |
| `←` / `→` | Previous / next page (or spread) |
| `Esc` | Close the current panel or popover |

## Built with

- [React 19](https://react.dev) and TypeScript
- [Vite 8](https://vite.dev), with the pdf.js worker bundled inline
- [pdf.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist` 6) for rendering, text layer and outline
- IndexedDB for all storage (no backend)
- CSS Modules and CSS variables for theming

## How it works

```
src/
  app/FolioContext.tsx        global state: view, books, notes, theme, settings
  pages/                      Library, Notes, Activity
  library/                    book cards, covers, PDF import
  reader/
    ReaderScreen.tsx          layout, the book shell, page-turn orchestration
    PdfViewport.tsx           one page: canvas + text layer + annotation overlay
    ReaderIsland.tsx          floating navigation and progress control
    ReaderRail.tsx            side rail (outline and panels)
    pdf/PdfEngine.ts          pdf.js wrapper: open, render, outline, text layer
  storage/                    IndexedDB access (books, files, covers, notes,
                              highlights, annotations, bookmarks, progress)
  themes/                     kindle.css, dark.css, lamplight.css
```

A few details worth knowing:

- **Double-buffered rendering.** Each page draws into an offscreen canvas and is swapped onto the visible one in a single step, so a slow render delays the new page instead of flashing blank paper.
- **Page turn without rotating live pages.** The turn animates snapshots of the two sheets in a separate 3D overlay, with the theme baked into the pixels so GPU compositors cannot drop a filter mid-flip.
- **Markup in percentages.** Highlight and annotation boxes are stored as fractions of the page box, so they survive any zoom level without recalculation.

## Privacy

Folio has no backend. Your PDFs are stored in your browser's IndexedDB and never uploaded. Clearing your browser's site data for Folio removes your library, so export anything you want to keep.

## Roadmap

- [x] Library, spread reader, page turn, themes
- [x] Highlights, annotations, bookmarks, notes
- [ ] Highlights page: every highlight and note per book, exportable as Markdown
- [ ] Search inside a book
- [ ] Library backup and restore
- [ ] Flashcards generated from highlights
- [ ] Installable offline app (PWA)

## Contributing

Issues and pull requests are welcome. Please open an issue first for larger changes, and run `npm run build` and `npm run lint` before submitting.

## License

MIT. See [LICENSE](LICENSE).

---

<div align="center">
Made by <a href="https://github.com/akshat-bit420">Akshat</a>
</div>
