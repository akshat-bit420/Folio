import { ProgressBar } from '../components/ProgressBar'
import type { Book, ReadingProgress } from '../types/models'
import { CoverArt } from './CoverArt'
import styles from './BookCard.module.css'

type BookCardProps = {
  book: Book
  progress?: ReadingProgress
  coverUrl?: string
  onOpen: () => void
}

export function BookCard({ book, progress, coverUrl, onOpen }: BookCardProps) {
  const percent = progress?.percent ?? 0
  return (
    <button type="button" className={styles.card} onClick={onOpen}>
      <span className={styles.coverBox}>
        {coverUrl ? (
          <img className={styles.coverImg} src={coverUrl} alt="" />
        ) : (
          <CoverArt title={book.title} />
        )}
      </span>
      <h2 className={styles.title}>{book.title}</h2>
      <ProgressBar value={percent} />
      <p className={styles.meta}>
        {progress && book.pageCount > 0
          ? `Page ${progress.lastPdfPage} of ${book.pageCount} · ${percent}% read`
          : 'Not started yet'}
      </p>
    </button>
  )
} 