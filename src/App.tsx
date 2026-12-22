import { useRef } from 'react'
import { FolioProvider, useFolio } from './app/FolioContext'
import { AppHeader } from './components/AppHeader'
import { LibraryPage } from './pages/LibraryPage'
import { NotebookPage } from './pages/NotebookPage'
import { ReaderScreen } from './reader/ReaderScreen'
import { PwaToasts } from './pwa/PwaToasts'
// import './themes/notes.css'

function Hint() {
  const { hint } = useFolio()
  if (!hint) return null
  return <div className="hint">{hint}</div>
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
      {view === 'notes' ? <NotebookPage /> : null}
      {view === 'activity' ? (
        <section className="notesPage">
          <div className="notesHead"><h1>Activity</h1></div>
          <p className="notesEmpty">Coming later.</p>
        </section>
      ) : null}
      <Hint />
      <PwaToasts />
    </>
  )
}

export default function App() {
  return (
    <FolioProvider>
      <Shell />
    </FolioProvider>
  )
} 