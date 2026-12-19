// The generated cover face, shared by shelf cards and the continue-reading
// card. Sizing comes from the parent box (aspect-ratio 3/4 there); this
// component only paints color, spine and title.
import { coverColors } from './cover'
import styles from './BookCard.module.css'

export function CoverArt({ title }: { title: string }) {
  const [base, dark] = coverColors(title)
  return (
    <span
      className={styles.gen}
      style={{ background: `linear-gradient(152deg, ${base} 0%, ${dark} 100%)` }}
    >
      <span className={styles.genSpine} aria-hidden="true" />
      <span className={styles.genTitle}>{title}</span>
    </span>
  )
} 