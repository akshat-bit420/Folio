// Generated book covers (Phase 1): when a PDF has no extractable cover
// image, the shelf still shows a real cover — a muted, title-derived
// color with a spine highlight and the title set in the display serif.
// The title is hashed into a fixed shelf palette so the same book always
// wears the same color in every view (and across restarts), and the
// palette tones are chosen to sit quietly in all four themes.
const PALETTE = [
  '#3E5C50', // shelf green
  '#7E3B2C', // clay red
  '#2E4370', // navy
  '#4A3A28', // walnut brown
  '#1F5A5A', // deep teal
  '#4E3A68', // plum
  '#5E5A2E', // olive
  '#6B3A3A', // oxblood
  '#34506B', // slate blue
] as const

function hashTitle(title: string): number {
  let h = 5381
  for (let i = 0; i < title.length; i++) h = (h * 33) ^ title.charCodeAt(i)
  return Math.abs(h)
}

function shade(hex: string, factor: number): string {
  // Darken a #rrggbb color toward black by `factor` (0..1).
  const n = parseInt(hex.slice(1), 16)
  const r = Math.round(((n >> 16) & 0xff) * factor)
  const g = Math.round(((n >> 8) & 0xff) * factor)
  const b = Math.round((n & 0xff) * factor)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

export function coverColors(title: string): [string, string] {
  const base = PALETTE[hashTitle(title) % PALETTE.length]
  return [base, shade(base, 0.62)]
} 