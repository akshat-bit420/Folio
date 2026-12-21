import { useEffect, useRef, useState } from 'react'
import { normalizeWithMap } from './pdf/PdfEngine'
import styles from './SearchMarks.module.css'

/** What the page overlay needs to draw temporary search marks: the settled
 * query and the currently selected match as a per-page ordinal (0-based
 * position of the match among that page's matches, in scan order). */
export type SearchMarksState = {
  query: string
  active: { page: number; ordinal: number } | null
}

type SearchMarksProps = {
  pageNumber: number
  state: SearchMarksState | null
}

type MarkRect = { x: number; y: number; w: number; h: number }

/** One drawn match: all its line boxes (a match can wrap across lines and
 * span several text-layer spans). */
type Mark = { rects: MarkRect[] }

/** Cap drawn marks per page so a very common word cannot bog the page down. */
const MAX_MARKS_PER_PAGE = 200
const READY_TIMEOUT_MS = 4000

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))

/**
 * Temporary in-book search marks for ONE page (Phase 3.5). Rendered inside
 * the page sheet, above the real-highlight overlay, with pointer-events
 * disabled so text selection and highlighting still work through it.
 *
 * Rects come from the rendered text layer DOM: the page's spans are folded
 * with the SAME normalization searchText() uses (shared normalizeWithMap),
 * with a normalized-char -> (span, offset) map, so the mark drawn is exactly
 * a match the panel listed. Per-span Range.getClientRects() yields one box
 * per line fragment, which handles matches that cross spans or wrap lines.
 * Boxes are stored as percentages of the page sheet, like real highlights,
 * so zoom transforms keep them aligned without recomputation. Recompute
 * happens only when the query/selection/page changes or the text layer
 * re-renders (MutationObserver) - never per frame. Nothing here touches
 * IndexedDB.
 */
export function SearchMarks({ pageNumber, state }: SearchMarksProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [marks, setMarks] = useState<Mark[]>([])
  const query = state?.query ?? ''
  const active = state?.active ?? null
  const isActivePage = active != null && active.page === pageNumber

  useEffect(() => {
    const root = rootRef.current
    const sheet = root?.parentElement
    const textLayer = sheet?.querySelector(':scope > .textLayer')
    if (!sheet || !(textLayer instanceof HTMLElement)) return

    const trimmed = query.trim()
    if (!trimmed) {
      setMarks([])
      return
    }

    let cancelled = false

    const measure = (): boolean => {
      if (cancelled) return true
      try {
        // The layer is tagged with the page whose text it holds; refuse any
        // stale or still-mounting layer (see renderTextLayer).
        if (textLayer.dataset.page !== String(pageNumber)) return false
        const spans = Array.from(textLayer.querySelectorAll(':scope > span'))
        if (spans.length === 0) return false

        const boxes = spans.map((span) => span.getBoundingClientRect())
        // Fold the page's span texts exactly like searchText folds the items,
        // but record which span and raw offset every normalized char came
        // from, so matched characters can be turned back into DOM ranges.
        // A span boundary only joins with a space when the next span sits on
        // a new visual line - the DOM equivalent of searchText's hasEOL
        // newline (mid-line style splits stay glued, like the engine's).
        let norm = ''
        const charMap: { span: number; offset: number }[] = []
        let pendingSpace = false
        for (let s = 0; s < spans.length; s++) {
          if (s > 0 && boxes[s - 1].height > 0) {
            const jumped = boxes[s].top - boxes[s - 1].top > boxes[s - 1].height * 0.5
            if (jumped && norm.length > 0) pendingSpace = true
          }
          const text = spans[s].textContent ?? ''
          for (let i = 0; i < text.length; i++) {
            const ch = text[i]
            if (/\s/.test(ch)) {
              if (norm.length > 0) pendingSpace = true
              continue
            }
            const folded = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
            if (!folded) continue
            if (pendingSpace) {
              norm += ' '
              charMap.push({ span: s, offset: i })
              pendingSpace = false
            }
            for (const part of folded) {
              norm += part
              charMap.push({ span: s, offset: i })
            }
          }
        }

        const needle = normalizeWithMap(trimmed).text
        if (!needle) {
          setMarks([])
          return true
        }

        const sheetBox = sheet.getBoundingClientRect()
        const found: Mark[] = []
        for (
          let at = norm.indexOf(needle);
          at !== -1 && found.length < MAX_MARKS_PER_PAGE;
          at = norm.indexOf(needle, at + needle.length)
        ) {
          const end = at + needle.length
          // Contiguous char runs per span -> one Range per run -> line boxes.
          const rects: MarkRect[] = []
          let run: { span: number; start: number; end: number } | null = null
          const flushRun = () => {
            if (!run) return
            const spanEl = spans[run.span]
            const node = spanEl.firstChild
            const length = node?.textContent?.length ?? -1
            if (node && node.nodeType === Node.TEXT_NODE && length >= run.end) {
              const range = document.createRange()
              range.setStart(node, run.start)
              range.setEnd(node, run.end)
              for (const box of range.getClientRects()) {
                if (box.width < 0.5 || box.height < 0.5) continue
                rects.push({
                  x: clamp01((box.left - sheetBox.left) / sheetBox.width),
                  y: clamp01((box.top - sheetBox.top) / sheetBox.height),
                  w: Math.min(1, box.width / sheetBox.width),
                  h: Math.min(1, box.height / sheetBox.height),
                })
              }
            }
            run = null
          }
          for (let c = at; c < end; c++) {
            const entry = charMap[c]
            if (!entry) continue
            if (run && run.span === entry.span && run.end === entry.offset) {
              run = { span: entry.span, start: run.start, end: entry.offset + 1 }
            } else {
              flushRun()
              run = { span: entry.span, start: entry.offset, end: entry.offset + 1 }
            }
          }
          flushRun()
          if (rects.length > 0) found.push({ rects })
          if (found.length >= MAX_MARKS_PER_PAGE) break
        }

        setMarks(found)
        return true
      } catch {
        // Detached mid-measure (page turning): retry via the poll/observer.
        return false
      }
    }

    // Poll until THIS page's text layer is mounted (or give up after a cap -
    // a textless scanned page never grows spans), then let the observer
    // catch re-renders (page turns wipe and remount the layer; theme swaps
    // re-render it). measure() is idempotent and cheap, and only touches
    // state when something actually re-rendered or the inputs changed.
    const startedAt = Date.now()
    const poll = window.setInterval(() => {
      if (measure() || Date.now() - startedAt > READY_TIMEOUT_MS) window.clearInterval(poll)
    }, 40)
    if (measure()) window.clearInterval(poll)
    const observer = new MutationObserver(() => {
      measure()
    })
    observer.observe(textLayer, { childList: true, attributeFilter: ['data-page'] })

    return () => {
      cancelled = true
      window.clearInterval(poll)
      observer.disconnect()
    }
  }, [query, pageNumber, active?.page, active?.ordinal])

  // The layer div ALWAYS renders (even empty): the measure effect finds the
  // page sheet through rootRef.current.parentElement, so the ref must exist
  // before the first measurement. An empty layer paints nothing.
  return (
    <div ref={rootRef} className={styles.layer} aria-hidden="true">
      {marks.map((mark, index) =>
        mark.rects.map((rect, rectIndex) => (
          <span
            key={`${index}-${rectIndex}`}
            className={
              isActivePage && active?.ordinal === index
                ? `${styles.mark} ${styles.markActive}`
                : styles.mark
            }
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
            }}
          />
        )),
      )}
    </div>
  )
} 