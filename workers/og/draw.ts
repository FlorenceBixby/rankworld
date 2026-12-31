// The look of a bracket's share picture: name, title, category, size and four entries on 1200x630.
// Big enough to read when a phone shows it a third of that size.
import { CARD_HEIGHT, CARD_WIDTH, type Card } from '../../src/lib/ogcard'
import { Text, clean, fontsFor, type Font, type Shaper } from './text'

const ENTRIES = 4
// The site's light colours (app/globals.css).
const INK = '#09090b', SOFT = '#52525b', LINE = '#d1d1d6', ACCENT = '#2563eb', PAPER = '#fafafa'
const LEFT = 64, WIDTH = CARD_WIDTH - 2 * LEFT

export interface Words { brand: [Text, Text]; title: Text; meta: Text; entries: Text[] }

/** The words of the card with their fonts, or null when the title can't be drawn properly. */
export function wordsOf(card: Card, allFonts: Font[]): Words | null {
  const fonts = fontsFor([card.title, ...card.entries].join(' '), allFonts)
  const title = new Text(clean(card.title), fonts, -22)
  if (!title.ok) return null
  const size = `${card.size} TEAMS`
  const meta = new Text(clean(card.category ? `${card.category.toUpperCase()} · ${size}` : size), fonts, 40)
  return {
    brand: [new Text('RANK', fonts, -10), new Text('WORLD', fonts, -10)],
    title,
    meta: meta.ok ? meta : new Text(size, fonts, 40),
    entries: card.entries.map(e => new Text(clean(e), fonts)).filter(t => t.ok).slice(0, ENTRIES),
  }
}

export function filesOf(words: Words): string[] {
  // "…" may be added to any text and comes from the first font that has it, which the name uses too.
  return [...new Set([...words.brand, words.title, words.meta, ...words.entries].flatMap(t => t.files))]
}

const n = (x: number) => String(Math.round(x * 100) / 100)

export function draw(words: Words, shaper: Shaper): string {
  /** A line of text inside its own box, which cuts off anything that sticks out. */
  const put = (t: Text, size: number, colour: string, box: { x: number; y: number; w: number; h: number; base: number; right?: boolean }) => {
    const { glyphs, width } = t.line(shaper)
    const scale = size / 1000
    const start = box.right || t.rtl ? box.w - width * scale : 0
    const paths = glyphs.map(g => {
      const d = shaper.outline(g.file, g.glyph)
      return d && `<path fill="${g.emoji ? ACCENT : colour}" transform="matrix(${scale} 0 0 ${-scale} ${n(start + g.x * scale)} ${n(box.base - g.y * scale)})" d="${d}"/>`
    })
    return `<svg x="${n(box.x)}" y="${n(box.y)}" width="${n(box.w)}" height="${n(box.h)}">${paths.join('')}</svg>`
  }

  const { title, entries } = words
  const out: string[] = []

  const [rank, world] = words.brand
  const brandWidth = rank.line(shaper).width * 0.04
  out.push(put(rank, 40, INK, { x: LEFT, y: 50, w: brandWidth, h: 50, base: 40 }))
  out.push(put(world, 40, ACCENT, { x: LEFT + brandWidth, y: 50, w: 220, h: 50, base: 40 }))
  const meta = words.meta.wrap(shaper, (WIDTH - 400) / 0.028, 1).lines[0]
  out.push(put(meta, 28, SOFT, { x: LEFT + 400, y: 50, w: WIDTH - 400, h: 50, base: 38, right: true }))

  // The biggest size at which the whole title fits without breaking a word; else the smallest, cut short.
  const top = 118, room = entries.length > 2 ? 276 : entries.length ? 368 : 450
  // Marks above and below the letters need more air between lines.
  const airy = title.files.some(f => /arabic|hebrew|devanagari|thai/.test(f)) ? 1.36 : 1.14
  let size = 0, lines: Text[] = []
  for (const s of [104, 92, 80, 70, 60, 52]) {
    const fit = title.wrap(shaper, WIDTH / (s / 1000), Math.min(4, Math.floor(room / (s * airy))))
    size = s
    lines = fit.lines
    if (fit.whole && !fit.split) break
  }
  const lead = size * airy
  const from = (room - lines.length * lead) / 2
  lines.forEach((l, i) => out.push(put(l, size, INK, { x: LEFT, y: top + from + (i - 0.2) * lead, w: WIDTH, h: lead * 1.5, base: size * 0.92 + 0.2 * lead })))

  const gap = 20, w = (WIDTH - gap) / 2, h = 76, rows = Math.ceil(entries.length / 2)
  entries.forEach((t, i) => {
    const x = LEFT + (i % 2) * (w + gap), y = CARD_HEIGHT - 48 - rows * h - (rows - 1) * 16 + Math.floor(i / 2) * (h + 16)
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#fff" stroke="${LINE}" stroke-width="2"/>`)
    const normal = t.wrap(shaper, (w - 48) / 0.036, 1), small = normal.whole ? 36 : 31
    const line = (normal.whole ? normal : t.wrap(shaper, (w - 48) / 0.031, 1)).lines[0]
    out.push(put(line, small, INK, { x: x + 24, y: y + 4, w: w - 48, h: h - 8, base: 34 + small * 0.36 }))
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}">`
    + `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${PAPER}"/><rect width="${CARD_WIDTH}" height="10" fill="${ACCENT}"/>${out.join('')}</svg>`
}
