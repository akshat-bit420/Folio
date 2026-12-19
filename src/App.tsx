import { useRef } from 'react'
import { FolioProvider, useFolio } from './app/FolioContext'
import { AppHeader } from './components/AppHeader'
import { LibraryPage } from './pages/LibraryPage'
import { ReaderScreen } from './reader/ReaderScreen'
// import './themes/notes.css'

function Hint() {
  const { hint } = useFolio()
  if (!hint) return null
  return <div className="hint">{hint}</div>
}

function NotesPage() {
  const { notes, createNote, saveNote, deleteNote, setView } = useFolio()
  return (
    <section className="notesPage">
      <div className="notesHead">
        <h1>Notes</h1>
        <div className="notesActions">
          <button type="button" onClick={() => void createNote()}>New note</button>
          <button type="button" onClick={() => setView('library')}>Library</button>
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
                <button type="button" onClick={() => void deleteNote(note.id)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Shell() {
  const { ready, view, importPdf, importing } = useFolio()
  // One hidden file input for the whole app: the header's Add PDF button
  // and the library's drop cell both trigger it (strict-mode-safe —
  // exactly one input[type=file] exists on non-reader views).
  const fileRef = useRef<HTMLInputElement>(null)
  const pickFile = () => fileRef.current?.click()
  if (!ready) return <div className="boot">Preparing your library…</div>
  return (
    <>
      <input
        ref={fileRef}
        className="srFile"
        type="file"
        accept="application/pdf"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importPdf(file)
        }}
      />
      {view !== 'reader' ? <AppHeader importing={importing} onAddPdf={pickFile} /> : null}
      {view === 'reader' ? <ReaderScreen /> : null}
      {view === 'library' ? <LibraryPage onPickFile={pickFile} /> : null}
      {view === 'notes' ? <NotesPage /> : null}
      {view === 'activity' ? (
        <section className="notesPage">
          <div className="notesHead"><h1>Activity</h1></div>
          <p className="notesEmpty">Coming later.</p>
        </section>
      ) : null}
      <Hint />
    </>
  )
}

export function App() {
  return (
    <FolioProvider>
      <Shell />
    </FolioProvider>
  )
} 