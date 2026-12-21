import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
} from 'pdfjs-dist'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
// Vite-bundled worker, inlined into the bundle (?worker&inline). The
// previous setup resolved the worker with new URL('...', import.meta.url),
// which Vite cannot rewrite for bare package specifiers — on Firefox the
// fallback resolution ends up at file:// and the browser blocks it ("may
// not load or link to file:///"). workerPort hands pdf.js a real Worker
// instance, and the inline suffix embeds the worker code so the build
// stays a single self-contained file (needed for the standalone Folio.html).
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'

GlobalWorkerOptions.workerPort = new PdfWorker()

/** The theme's page-transform token (--page-filter), or '' when the theme
 * sets none. Dark mode defines the inversion; kindle/lamplight don't
 * (lamplight warms the page through the multiply tint overlay instead,
 * which never touches bitmap sharpness). */
export function activePageFilter(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--page-filter')
    .trim()
  return value && value !== 'none' ? value : ''
}

/** Whether this browser supports ctx.filter (the bake path). When true, the
 * engine bakes --page-filter into the page bitmap itself at render time and
 * the sheet drops its live CSS filter ([data-page-baked] in the module css)
 * — a baked bitmap composites 1:1 exactly like the unfiltered themes, while
 * a live CSS filter rasterizes the sheet layer and reads fuzzy. When false,
 * the sheet keeps the live filter as the fallback and bakeFace applies the
 * transform itself. */
export const PAGE_FILTER_BAKED = (() => {
  try {
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return false
    // Assign-and-see: browsers without ctx.filter ignore the assignment and
    // keep 'none'. Chromium normalizes the serialized value ('invert(100%)'
    // for 'invert(1)'), so comparing against the assigned string is NOT a
    // valid check — only "did the property change away from none".
    ctx.filter = 'invert(1)'
    return ctx.filter !== 'none' && ctx.filter !== ''
  } catch {
    return false
  }
})()

export type PageSize = {
  width: number
  height: number
}

/** One flattened row of the document outline (table of contents). */
export type OutlineEntry = {
  title: string
  /** 1-based page the entry points at. */
  pageNumber: number
  /** 0 for top-level entries (parts), 1 for chapters, 2 for sections, ... */
  depth: number
}

/** One in-book search hit. `index` is the 1-based ordinal of the hit within
 * the document scan order. The snippet is a ~60 character raw-text slice
 * around the match; matchStart/matchEnd are offsets into that slice so the
 * UI can bold exactly the matched characters. */
export type SearchMatch = {
  page: number
  index: number
  snippet: string
  matchStart: number
  matchEnd: number
}

/** Result of a full or aborted searchText() run. */
export type SearchResult = {
  matches: SearchMatch[]
  /** true when the scan stopped early because MAX_SEARCH_MATCHES was hit */
  capped: boolean
  /** true when the caller's signal aborted the scan mid-way */
  aborted: boolean
  /** 1-based count of pages actually scanned before the run stopped */
  scanned: number
  total: number
  /** false only when a full, uncapped scan found no extractable text at
   * all - the signature of a scanned/image-only PDF. */
  hasText: boolean
}

/** Hard ceiling on matches per search, so a common word in a 900-page book
 * cannot produce an unbounded list. */
export const MAX_SEARCH_MATCHES = 300

/** One page's text, normalized for search, plus a map from normalized
 * character index back to raw index so snippets keep the original text. */
type PageText = {
  raw: string
  text: string
  map: number[]
}

/** Case- and diacritics-insensitive normalization that keeps a per-character
 * map back to the raw string: NFD-decompose, strip combining marks, fold to
 * lowercase, collapse whitespace runs into one space. Whitespace is mapped
 * to the raw index of the character that follows it, so a match starting on
 * the collapsed space still resolves to a real raw offset.
 * Exported for SearchMarks: the page overlay must fold text EXACTLY the way
 * searchText does, or the marks it draws will not be the matches listed. */
export function normalizeWithMap(raw: string): { text: string; map: number[] } {
  const out: string[] = []
  const map: number[] = []
  let pendingSpace = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (/\s/.test(ch)) {
      if (out.length > 0) pendingSpace = true
      continue
    }
    const folded = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    if (!folded) continue
    if (pendingSpace) {
      out.push(' ')
      map.push(i)
      pendingSpace = false
    }
    for (const part of folded) {
      out.push(part)
      map.push(i)
    }
  }
  return { text: out.join(''), map }
}

export class PdfEngine {
  private doc: PDFDocumentProxy | null = null
  private loadingTask: PDFDocumentLoadingTask | null = null
  /** Normalized search text per page for the CURRENT document. Created
   * lazily by searchText(), wiped in destroy() (open() destroys first, so
   * a new document never inherits the old one's cache). */
  private textCache: Map<number, PageText> | null = null

  async open(source: Blob | ArrayBuffer): Promise<void> {
    await this.destroy()
    const data =
      source instanceof Blob ? new Uint8Array(await source.arrayBuffer()) : new Uint8Array(source)
    this.loadingTask = getDocument({ data })
    this.doc = await this.loadingTask.promise
  }

  get pageCount(): number {
    return this.doc?.numPages ?? 0
  }

  async getTitle(): Promise<string | null> {
    if (!this.doc) return null
    try {
      const meta = await this.doc.getMetadata()
      const info = meta.info as { Title?: string } | undefined
      const title = info?.Title?.trim()
      return title || null
    } catch {
      return null
    }
  }

  /**
   * Flattens the PDF's embedded outline (table of contents) into rows in
   * document order, each resolved to a real page number. Entries whose
   * destination cannot be resolved (broken refs, external links) are
   * skipped, so a partially broken outline still shows its usable rows.
   * An empty list means the document has no outline.
   */
  async getOutline(): Promise<OutlineEntry[]> {
    if (!this.doc) return []
    const doc = this.doc
    const raw = await doc.getOutline()
    if (!raw || raw.length === 0) return []

    // Flatten first so page lookups can run concurrently — each getPageIndex
    // is a worker round trip, and sequential awaits would visibly stall a
    // several-hundred-entry book outline.
    const flat: { title: string; depth: number; dest: unknown }[] = []
    const walk = (items: typeof raw, depth: number) => {
      for (const item of items ?? []) {
        flat.push({ title: item.title?.trim() || 'Untitled section', depth, dest: item.dest })
        walk(item.items, depth + 1)
      }
    }
    walk(raw, 0)

    // Destinations repeat a lot (parts pointing at the same page as their
    // first chapter, named destinations reused across entries), so resolve
    // each unique destination once and share that promise.
    const cache = new Map<string, Promise<number | null>>()
    const resolvePage = (dest: unknown): Promise<number | null> => {
      const key = Array.isArray(dest)
        ? `ref:${String((dest[0] as { num?: unknown } | undefined)?.num)}:${String((dest[0] as { gen?: unknown } | undefined)?.gen)}`
        : typeof dest === 'string'
          ? `named:${dest}`
          : 'none'
      let pending = cache.get(key)
      if (!pending) {
        pending = (async () => {
          try {
            const explicit = Array.isArray(dest)
              ? dest
              : typeof dest === 'string'
                ? await doc.getDestination(dest)
                : null
            const ref = explicit?.[0] as { num?: unknown } | undefined
            if (!ref || typeof ref.num !== 'number') return null
            return (await doc.getPageIndex(ref as { num: number; gen: number })) + 1
          } catch {
            return null
          }
        })()
        cache.set(key, pending)
      }
      return pending
    }

    const pages = await Promise.all(flat.map((entry) => resolvePage(entry.dest)))
    return flat
      .map((entry, index) => ({ ...entry, pageNumber: pages[index] ?? 0 }))
      .filter((entry) => entry.pageNumber > 0)
  }

  /**
   * In-book text search. Walks pages one by one, awaiting between pages so
   * the UI never stalls, and honours args.signal.aborted before each page.
   * Matching is case-insensitive with diacritics and whitespace normalized
   * away ("caf\u00e9" matches "cafe"). Extracted page text is cached for the
   * current document (freed in destroy()), so a second search over the same
   * book does not re-walk the worker. Stops at MAX_SEARCH_MATCHES hits and
   * reports that through SearchResult.capped.
   */
  async searchText(
    query: string,
    args: { signal?: AbortSignal; onProgress?: (scanned: number, total: number) => void } = {},
  ): Promise<SearchResult> {
    if (!this.doc) throw new Error('PDF is not open')
    const doc = this.doc
    const total = doc.numPages
    const needle = normalizeWithMap(query).text
    if (!needle) {
      return { matches: [], capped: false, aborted: false, scanned: 0, total, hasText: true }
    }
    if (!this.textCache) this.textCache = new Map<number, PageText>()
    const cache = this.textCache

    const matches: SearchMatch[] = []
    let capped = false
    let aborted = false
    let scanned = 0
    let chars = 0

    for (let page = 1; page <= total; page++) {
      if (args.signal?.aborted) {
        aborted = true
        break
      }
      let pageText = cache.get(page)
      if (!pageText) {
        const content = await (await doc.getPage(page)).getTextContent()
        let raw = ''
        for (const item of content.items) {
          if ('str' in item) raw += item.str + (item.hasEOL ? '\n' : '')
        }
        const norm = normalizeWithMap(raw)
        pageText = { raw, text: norm.text, map: norm.map }
        cache.set(page, pageText)
      }
      scanned = page
      chars += pageText.text.length
      args.onProgress?.(scanned, total)

      for (
        let at = pageText.text.indexOf(needle);
        at !== -1;
        at = pageText.text.indexOf(needle, at + needle.length)
      ) {
        const rawStart = pageText.map[at] ?? 0
        const rawEnd = (pageText.map[at + needle.length - 1] ?? rawStart - 1) + 1
        // ~60 raw characters centered loosely on the match; offsets stay
        // exact because the snippet is a plain slice (no ellipsis padding).
        const start = Math.max(0, rawStart - 20)
        const end = Math.min(pageText.raw.length, rawEnd + 40)
        matches.push({
          page,
          index: matches.length + 1,
          snippet: pageText.raw.slice(start, end),
          matchStart: rawStart - start,
          matchEnd: rawEnd - start,
        })
        if (matches.length >= MAX_SEARCH_MATCHES) {
          capped = true
          break
        }
      }
      if (capped) break
      // Yield to the event loop between pages so a big book never blocks
      // the UI thread with back-to-back worker fetches.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    return {
      matches,
      capped,
      aborted,
      scanned,
      total,
      hasText: capped || chars > 0,
    }
  }

  async getPageSize(pageNumber: number): Promise<PageSize> {
    if (!this.doc) throw new Error('PDF is not open')
    const page = await this.doc.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 1 })
    return { width: viewport.width, height: viewport.height }
  }

  async renderPage(args: {
    pageNumber: number
    canvas: HTMLCanvasElement
    scale: number
    /** Render into an offscreen buffer and only touch the live canvas once
     * the page is fully drawn. Turn-commit renders pass true: the flip
     * sheet covers the slot it lands on, but never the neighbouring one —
     * sizing/clearing the live canvas up front showed that neighbour a
     * content-less paper page (and pdf.js's incremental flush a half-drawn
     * one) for as long as the render took: the white blink at the end of
     * slow turns. Deferred, the canvas keeps its PREVIOUS page's pixels
     * until the finished render is blitted in one operation, so a slow
     * render costs a late content swap, never a flash of blank paper. */
    deferResize?: boolean
    /** Bake the theme's page transform (--page-filter) into the bitmap.
     * Default true: reader pages carry the theme's night look in their
     * pixels. Library covers pass false — a cover is the document itself,
     * not a themed snapshot, and imports can happen in any theme. */
    bakeTransform?: boolean
  }): Promise<RenderTask> {
    if (!this.doc) throw new Error('PDF is not open')
    const page = await this.doc.getPage(args.pageNumber)
    const viewport = page.getViewport({ scale: args.scale })
    // Render at the screen's actual pixel density: one bitmap pixel per
    // DEVICE pixel, so glyph edges are as sharp as the browser's own PDF
    // viewer. THE BLUR ROOT CAUSE (found in v43, after three packs of
    // "device-resolution rendering" that never engaged): the side guard
    // below was Math.min(1, …), which silently capped outputScale at 1 —
    // every render was 1 bitmap pixel per CSS pixel, and any screen with
    // fractional or >1 density (Windows 125%/150% scaling, retina, phones)
    // upscaled the bitmap and read it as soft, "scaled down" text. Headless
    // verification at dpr 1 was always 1:1, which is why the proof PNGs
    // looked crisp while real machines did not. Now the guard only CLAMPS:
    // density starts at rawDpr and shrinks solely to honour the 16384-side
    // texture limit and the memory ceiling — never below what the screen
    // needs unless the page is genuinely enormous.
    const rawDpr = window.devicePixelRatio || 1
    const rawPixels = viewport.width * viewport.height * rawDpr * rawDpr
    const iOSCanvas =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const MAX_BUFFER_PIXELS = iOSCanvas ? 33_554_432 : 67_108_864
    const sideCeiling = Math.min(
      rawDpr,
      16384 / (viewport.width * rawDpr),
      16384 / (viewport.height * rawDpr),
    )
    const outputScale = Math.min(
      sideCeiling,
      rawPixels <= MAX_BUFFER_PIXELS
        ? rawDpr
        : Math.max(1, rawDpr * Math.sqrt(MAX_BUFFER_PIXELS / rawPixels)),
    )
    const canvas = args.canvas

    // All drawing targets the buffer; the live canvas BITMAP is only written
    // by the final blit.
    const buffer = document.createElement('canvas')
    // Round, never floor: the bitmap must carry every device pixel the CSS
    // box will occupy. A floored bitmap at a fractional viewport loses the
    // last device-pixel row/column and the compositor stretches the texture
    // over the box — a sub-pixel resample that reads as mush on text.
    buffer.width = Math.round(viewport.width * outputScale)
    buffer.height = Math.round(viewport.height * outputScale)

    if (!args.deferResize) {
      // Zooms re-render at a new scale: adopt the new CSS size right away so
      // the layout is already correct (text layer, annotations and the page
      // box all align to it), and KEEP the old bitmap — it stretches over the
      // new box as a soft preview until the finished render blits. Resizing
      // the live bitmap up front (the old behaviour) cleared the visible
      // canvas and flashed blank paper for as long as the render took, which
      // is exactly when renders are slowest (deep zooms). Turn-commit renders
      // keep deferResize: the flip sheet covers the landing slot, and the
      // exposed neighbour must not see a stretched stale page.
      // The CSS size is the EXACT viewport size, never floored: the canvas
      // bitmap and the laid-out box must agree to the device pixel or the
      // compositor resamples (canvas 1:1 with the screen stays sharp; even a
      // slight resample looks mushy under a theme filter). The text-layer
      // container uses the same exact size, so spans sit exactly on glyphs.
      canvas.style.width = `${viewport.width}px`
      canvas.style.height = `${viewport.height}px`
    }

    const ctx = buffer.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas is unavailable')

    // Fidelity: the page backing is plain white, like the browser's own PDF
    // viewer. Themes dress the reader around the page (room, frame, toolbar)
    // and never recolor the document itself. The old --pdf-paper fill baked
    // each theme's tint (warm cream, sepia) into the canvas pixels, which the
    // multiply blend then darkened further.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, buffer.width, buffer.height)

    const task = page.render({
      canvasContext: ctx,
      canvas: buffer,
      viewport,
      transform: [outputScale, 0, 0, outputScale, 0, 0],
    })
    // Blit in the task's own resolution order: this handler is registered
    // before any caller can await task.promise, so callers that gate on it
    // (the paint gate in ReaderScreen) observe the blitted pixels, and the
    // sheet never releases over a canvas that hasn't actually swapped. A
    // cancelled or failed render skips the blit and the live canvas keeps
    // its previous content until the next render lands.
    task.promise.then(
      () => {
        canvas.width = buffer.width
        canvas.height = buffer.height
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`
        const liveCtx = canvas.getContext('2d', { alpha: false })
        if (liveCtx) {
          // Bake the theme's page transform (dark mode's inversion) into the
          // BITMAP here, once, at render resolution — inside the same single
          // blit that swaps the page in. A live CSS filter on .sheet
          // rasterizes the sheet layer and reads fuzzy (worst on dense
          // scripts), and it re-rasterizes on every zoom; a baked bitmap
          // composites 1:1 exactly like the unfiltered themes, and every
          // re-render (page change, zoom, THEME SWITCH) re-bakes at the new
          // density, so zoomed quality is purely bitmap quality. Browsers
          // without ctx.filter skip the bake and keep the live .sheet
          // filter as the fallback ([data-page-baked] is never set).
          const token = args.bakeTransform === false ? '' : activePageFilter()
          if (token && PAGE_FILTER_BAKED) {
            liveCtx.filter = token
            liveCtx.drawImage(buffer, 0, 0)
            liveCtx.filter = 'none'
            canvas.parentElement?.setAttribute('data-page-baked', 'true')
          } else {
            liveCtx.drawImage(buffer, 0, 0)
            canvas.parentElement?.removeAttribute('data-page-baked')
          }
        }
      },
      () => {
        // Cancelled or failed: keep the previous page's pixels.
      },
    )
    return task
  }

  /**
   * Mounts the invisible text layer for one page.
   *
   * `page.getTextContent()` is awaited BEFORE the container is touched, so the
   * previous page's spans stay in place (and selectable) while the worker
   * fetches text for a far page. The container is only cleared at the last
   * possible moment, right before the new spans are appended.
   *
   * Returns how many real text items the page has so the caller can tell a
   * legitimately blank page apart from a failed mount.
   */
  async renderTextLayer(args: {
    pageNumber: number
    container: HTMLElement
    scale: number
  }): Promise<{ layer: TextLayer; textItems: number }> {
    if (!this.doc) throw new Error('PDF is not open')
    const page = await this.doc.getPage(args.pageNumber)
    const viewport = page.getViewport({ scale: args.scale })
    const textContent = await page.getTextContent()
    const textItems = textContent.items.filter((item) => 'str' in item && item.str !== '').length

    args.container.replaceChildren()
    // Exact viewport size, matching the canvas (see renderPage): the text
    // layer must sit on the same fractional box as the glyphs or highlight
    // rectangles drift a pixel off the ink.
    args.container.style.width = `${viewport.width}px`
    args.container.style.height = `${viewport.height}px`
    args.container.style.setProperty('--total-scale-factor', String(args.scale))

    const layer = new TextLayer({
      textContentSource: textContent,
      container: args.container,
      viewport,
    })
    await layer.render()

    // Tag the layer with the page whose text it currently holds. Selection
    // capture uses this tag to refuse anchoring text from a stale layer.
    args.container.dataset.page = String(args.pageNumber)
    args.container.dataset.items = String(textItems)
    return { layer, textItems }
  }

  async renderCoverBlob(): Promise<Blob | null> {
    if (!this.doc) return null
    const canvas = document.createElement('canvas')
    // bakeTransform: false — the library cover is the document itself, not a
    // themed snapshot; imports can happen in dark mode and the grid must not
    // fill up with inverted negatives.
    const task = await this.renderPage({ pageNumber: 1, canvas, scale: 0.35, bakeTransform: false })
    await task.promise
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    })
  }

  async destroy(): Promise<void> {
    if (this.loadingTask) {
      await this.loadingTask.destroy()
      this.loadingTask = null
      this.doc = null
    }
    // Free the per-document search text cache with the document.
    this.textCache = null
  }
} 