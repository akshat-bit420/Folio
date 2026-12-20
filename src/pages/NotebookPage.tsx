// The Notebook (Phase 2) — the upgraded 'notes' view. Built on what the
// view already was (a freeform PersonalNote scratchpad, kept below as
// "Loose notes"), now showing every highlight and note for a chosen book,
// grouped by the PDF's own outline chapters (PdfEngine.getOutline), with
// jump-to-page, delete, inline note editing and a Markdown export.
import { useEffect, useMemo, useState } from 'react'
import { useFolio } from '../app/FolioContext'
import { NotebookEntry } from '../components/NotebookEntry'
import { PdfEngine, type OutlineEntry } from '../reader/pdf/PdfEngine'
import { annotationsRepo, filesRepo, highlightsRepo } from '../storage/repos'
import type { Annotation, Highlight, HighlightColor } from '../types/models'
import { nowIso } from '../utils/time'
import styles from './NotebookPage.module.css'

type MarkEntry = {
  key: string
  id: string
  kind: 'highlight' | 'note'
  page: number
  quote: string
  note?: string
  color?: HighlightColor
  createdAt: string
}

// The chapter a page sits in — the last outline entry at or before it, the
// deepest one winning on a shared start page (same rule the reader uses).
function chapterForPage(outline: OutlineEntry[], page: number): string | null {
  let best: OutlineEntry | null = null
  for (const entry of outline) {
    if (entry.pageNumber > page) continue
    if (
      !best ||
      entry.pageNumber > best.pageNumber ||
      (entry.pageNumber === best.pageNumber && entry.depth > best.depth)
    ) {
      best = entry
    }
  }
  return best ? best.title : null
}

export function NotebookPage() {
  const { books, notes, createNote, saveNote, deleteNote, openBook } = useFolio()
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null)
  const [highlights, setHighlights] = useState<Highlight[]>([])
  const [annotations, setAnnotations] = useState<Annotation[]>([])
  const [outline, setOutline] = useState<OutlineEntry[]>([])
  const [outlineNote, setOutlineNote] = useState<'none' | 'loading' | 'ready'>('ready')

  // Most recently opened book first; keep the picker honest when books change.
  const orderedBooks = useMemo(
    () =>
      [...books].sort((a, b) =>
        (b.lastOpenedAt ?? b.importedAt).localeCompare(a.lastOpenedAt ?? a.importedAt),
      ),
    [books],
  )

  useEffect(() => {
    if (orderedBooks.length === 0) {
      setSelectedBookId(null)
      return
    }
    if (!selectedBookId || !orderedBooks.some((book) => book.id === selectedBookId)) {
      setSelectedBookId(orderedBooks[0].id)
    }
  }, [orderedBooks, selectedBookId])

  const selectedBook = orderedBooks.find((book) => book.id === selectedBookId) ?? null

  // Everything for the selected book: markup from IndexedDB, chapters from
  // the PDF's real outline (a throwaway engine just for getOutline, torn
  // down on change/unmount). No outline → the page falls back to "Page N"
  // groups, matching what the reader shows for such books.
  useEffect(() => {
    if (!selectedBook) {
      setHighlights([])
      setAnnotations([])
      setOutline([])
      return
    }
    let cancelled = false
    const engine = new PdfEngine()
    const load = async () => {
      const [nextHighlights, nextAnnotations, blob] = await Promise.all([
        highlightsRepo.forBook(selectedBook.id),
        annotationsRepo.forBook(selectedBook.id),
        filesRepo.get(selectedBook.id),
      ])
      if (cancelled) return
      setHighlights(nextHighlights)
      setAnnotations(nextAnnotations)
      setOutlineNote('loading')
      let nextOutline: OutlineEntry[] = []
      if (blob) {
        try {
          await engine.open(blob)
          nextOutline = await engine.getOutline()
        } catch {
          nextOutline = []
        }
      }
      if (!cancelled) {
        setOutline(nextOutline)
        setOutlineNote('ready')
      }
    }
    void load()
    return () => {
      cancelled = true
      void engine.destroy()
    }
  }, [selectedBook])

  const entries = useMemo<MarkEntry[]>(
    () =>
      [
        ...highlights.map((highlight) => ({
          key: highlight.id,
          id: highlight.id,
          kind: 'highlight' as const,
          page: highlight.anchor.pageNumber,
          quote: highlight.anchor.selectedText,
          color: highlight.color,
          createdAt: highlight.createdAt,
        })),
        ...annotations.map((annotation) => ({
          key: annotation.id,
          id: annotation.id,
          kind: 'note' as const,
          page: annotation.anchor.pageNumber,
          quote: annotation.anchor.selectedText,
          note: annotation.body,
          createdAt: annotation.createdAt,
        })),
      ].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)),
    [highlights, annotations],
  )

  // Chapter groups in page order; books without an outline group by page.
  const groups = useMemo(() => {
    const map = new Map<string, MarkEntry[]>()
    for (const entry of entries) {
      const label =
        outline.length > 0 ? (chapterForPage(outline, entry.page) ?? `Page ${entry.page}`) : `Page ${entry.page}`
      const bucket = map.get(label)
      if (bucket) bucket.push(entry)
      else map.set(label, [entry])
    }
    return [...map.entries()]
  }, [entries, outline])

  const deleteHighlight = async (id: string) => {
    await highlightsRepo.remove(id)
    setHighlights((current) => current.filter((item) => item.id !== id))
  }

  const deleteAnnotation = async (id: string) => {
    await annotationsRepo.remove(id)
    setAnnotations((current) => current.filter((item) => item.id !== id))
  }

  const editAnnotation = async (id: string, body: string) => {
    const current = annotations.find((item) => item.id === id)
    if (!current) return
    const next = { ...current, body, updatedAt: nowIso() }
    await annotationsRepo.put(next)
    setAnnotations((all) => all.map((item) => (item.id === id ? next : item)))
  }

  // Markdown export: # title, ## chapter, > quote (p. N), note — one file
  // per book, downloaded through a Blob + anchor click, URL freed right after.
  const exportMarkdown = () => {
    if (!selectedBook || entries.length === 0) return
    const lines: string[] = [`# ${selectedBook.title}`, '']
    for (const [label, group] of groups) {
      lines.push(`## ${label}`, '')
      for (const entry of group) {
        lines.push(`> ${entry.quote.replace(/\s+/g, ' ').trim()} (p. ${entry.page})`, '')
        if (entry.note) lines.push(entry.note, '')
      }
    }
    const slug =
      selectedBook.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'notebook'
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${slug}.md`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  if (books.length === 0) {
    return (
      <section className="notesPage">
        <div className="notesHead">
          <h1>Notebook</h1>
        </div>
        <p className="notesEmpty">
          Nothing here yet — import a book and mark it up while reading.
        </p>
      </section>
    )
  }

  return (
    <section className="notesPage">
      <div className="notesHead">
        <h1>Notebook</h1>
        <div className="notesActions">
          <select
            className={styles.picker}
            value={selectedBookId ?? ''}
            aria-label="Book"
            onChange={(event) => setSelectedBookId(event.target.value)}
          >
            {orderedBooks.map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportMarkdown}
            disabled={entries.length === 0}
            title={entries.length === 0 ? 'Nothing to export yet' : `Export ${selectedBook?.title ?? ''} as Markdown`}
          >
            Export as Markdown
          </button>
        </div>
      </div>

      {outlineNote === 'loading' ? (
        <p className="notesEmpty">Reading the book’s outline…</p>
      ) : entries.length === 0 ? (
        <p className="notesEmpty">
          No highlights or notes in this book yet — select text while reading to make some.
        </p>
      ) : (
        groups.map(([label, group]) => (
          <section key={label} className={styles.group}>
            <h2 className={styles.groupTitle}>{label}</h2>
            <div className={styles.groupList}>
              {group.map((entry) => (
                <NotebookEntry
                  key={entry.key}
                  kind={entry.kind}
                  quote={entry.quote}
                  note={entry.note}
                  pageNumber={entry.page}
                  chapter={outline.length > 0 ? chapterForPage(outline, entry.page) : null}
                  color={entry.color}
                  onOpen={() => void openBook(selectedBook!.id, entry.page)}
                  onDelete={
                    entry.kind === 'highlight'
                      ? () => void deleteHighlight(entry.id)
                      : () => void deleteAnnotation(entry.id)
                  }
                  onEditNote={
                    entry.kind === 'note' ? (body) => void editAnnotation(entry.id, body) : undefined
                  }
                />
              ))}
            </div>
          </section>
        ))
      )}

      <section className={styles.loose}>
        <div className={styles.looseHead}>
          <h2 className={styles.groupTitle}>Loose notes</h2>
          <div className="notesActions">
            <button type="button" onClick={() => void createNote()}>
              New note
            </button>
          </div>
        </div>
        {notes.length === 0 ? (
          <p className="notesEmpty">No notes yet. Create one to start writing.</p>
        ) : (
          <div className="notesGrid">
            {notes.map((note) => (
              <div key={note.id} className="noteCard">
                <input
                  className="noteTitle"
                  value={note.title}
                  onChange={(event) => void saveNote({ ...note, title: event.target.value })}
                />
                <textarea
                  className="noteBody"
                  placeholder="Write anything here…"
                  value={note.content}
                  onChange={(event) => void saveNote({ ...note, content: event.target.value })}
                />
                <div className="noteFoot">
                  <span>{new Date(note.updatedAt).toLocaleString()}</span>
                  <button type="button" onClick={() => void deleteNote(note.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  )
} 