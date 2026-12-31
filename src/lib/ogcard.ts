// What the share picture of a bracket shows, and its address. Used by the bracket page, which links
// to the picture, and by workers/og, which draws it. No framework imports, so both can use it.
import type { BracketData, BracketRow } from './types'

/** Raise this when the look of the picture changes, so sites that keep pictures fetch the new one. */
export const CARD_DESIGN = 1
export const CARD_WIDTH = 1200
export const CARD_HEIGHT = 630
/** Entries handed to the picture. It shows the first few of these that it can draw. */
const MAX_ENTRIES = 8
const MAX_TEXT = 160

export interface Card {
  title: string
  category: string
  size: number
  entries: string[]
}

/** The columns the picture needs. */
export type CardRow = Pick<BracketRow, 'data' | 'is_public'>

const text = (v: unknown) => (typeof v === 'string' ? [...v.trim()].slice(0, MAX_TEXT).join('') : '')

/**
 * The bracket's card, or null when it gets the plain site picture. Only brackets that Browse and the
 * sitemap list have one: a bracket hidden by reports still opens from its link, but isn't advertised.
 */
export function cardOf(row: CardRow | null | undefined, parsed?: BracketData): Card | null {
  if (!row || row.is_public !== 1) return null
  try {
    const data = parsed ?? (JSON.parse(row.data) as BracketData)
    const title = text(data.title)
    if (!title) return null
    const entries = [...(data.left?.[0] ?? []), ...(data.right?.[0] ?? [])]
      .flatMap(m => [m.top, m.bottom])
      .filter(t => t && text(t.name))
      .sort((a, b) => a!.seed - b!.seed)
      .slice(0, MAX_ENTRIES)
      .map(t => text(t!.name))
    return { title, category: text(data.category), size: Number(data.size) || 0, entries }
  } catch {
    return null
  }
}

/**
 * Changes whenever something on the picture does. Not a secret, only a short fingerprint (cyrb53).
 * Synchronous on purpose: the bracket page must not wait for anything after its lookup.
 */
export function cardVersion(card: Card): string {
  const drawn = JSON.stringify([CARD_DESIGN, card.title, card.category, card.size, card.entries])
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < drawn.length; i++) {
    const c = drawn.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0')
}

export function cardPath(shareToken: string, card: Card): string {
  return `/og/${shareToken}/${cardVersion(card)}.png`
}

export function cardAlt(card: Card): string {
  return `${card.title}: ${card.category ? `${card.category} ` : ''}bracket with ${card.size} teams on Rankworld`
}
