import type { Annotation, Highlight, HighlightColor } from '../types/models'
import styles from './OverlayLayer.module.css'

type OverlayLayerProps = {
  highlights: Highlight[]
  annotations: Annotation[]
  activeAnnotationId: string | null
  onSelectAnnotation: (id: string | null) => void
}

// The four highlighter inks, in palette order. The wash itself resolves
// through the theme variable (--hl-<ink>, falling back to --highlight) set
// INLINE on each span: a copy whose OverlayLayer.module.css predates the
// per-ink classes then still paints every highlight instead of rendering an
// invisible, backgroundless box. 'amber' covers highlights saved before
// colors existed (color === undefined).
const INKS: HighlightColor[] = ['amber', 'sage', 'rose', 'sky']
const inkOf = (color: HighlightColor | undefined): HighlightColor =>
  color != null && INKS.includes(color) ? color : 'amber'

/**
 * The markup overlay for one page. Rects arrive normalized to the page box
 * (see capturePageSelection), so a plain percentage-positioned box survives
 * zoom re-renders without recomputation. The layer never captures pointer
 * events; only annotation markers opt back in. Both rect kinds are drawn at
 * their true captured size — inflating them (a min-height for clickability)
 * made annotation boxes overrun a line below the selected text.
 */
export function OverlayLayer({
  highlights,
  annotations,
  activeAnnotationId,
  onSelectAnnotation,
}: OverlayLayerProps) {
  return (
    <div className={styles.layer} aria-hidden={annotations.length === 0}>
      {highlights.map((highlight) => {
        const ink = inkOf(highlight.color)
        return highlight.anchor.rects.map((rect, index) => (
          <span
            key={`${highlight.id}-${index}`}
            className={styles.highlight}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
              background: `var(--hl-${ink}, var(--highlight))`,
            }}
          />
        ))
      })}
      {annotations.map((annotation) =>
        annotation.anchor.rects.map((rect, index) => (
          <button
            key={`${annotation.id}-${index}`}
            type="button"
            className={
              annotation.id === activeAnnotationId
                ? `${styles.annotation} ${styles.annotationActive}`
                : styles.annotation
            }
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
            }}
            onClick={(event) => {
              event.stopPropagation()
              onSelectAnnotation(annotation.id)
            }}
            aria-label={`Annotation: ${annotation.body.slice(0, 40)}`}
          />
        )),
      )}
    </div>
  )
} 