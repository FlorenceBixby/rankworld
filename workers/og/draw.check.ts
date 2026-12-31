import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import harfbuzz from 'harfbuzzjs/hbjs.js'
import type { Card } from '../../src/lib/ogcard'
import { draw, filesOf, wordsOf } from './draw'
import { makeShaper } from './shaper'
import { clean, fontsFor, Text, type Font } from './text'

const here = import.meta.dirname
const read = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const wasm = (name: string) => createRequire(import.meta.url).resolve(name)
const fonts: Font[] = JSON.parse(readFileSync(join(here, 'assets/fonts.json'), 'utf8'))
let shaper: ReturnType<typeof makeShaper>

beforeAll(async () => {
  shaper = makeShaper(harfbuzz((await WebAssembly.instantiate(read(wasm('harfbuzzjs/hb.wasm')))).instance))
  for (const f of fonts) shaper.add(f.file, read(join(here, 'assets', f.file)))
  await initWasm(read(wasm('@resvg/resvg-wasm/index_bg.wasm')))
})

const card = (title: string, entries = ['One', 'Two', 'Three', 'Four'], category = 'Food'): Card => ({ title, category, size: 16, entries })
const svgOf = (c: Card) => { const words = wordsOf(c, fonts); return words && draw(words, shaper) }
function render(svg: string) {
  const image = new Resvg(svg, { font: { loadSystemFonts: false } }).render()
  return { png: image.asPng(), pixels: image.pixels, width: image.width, height: image.height }
}

const cards: [string, Card][] = [
  ['short', card('Best Pizza')],
  ['longest', card('The Most Rewatchable Science Fiction and Fantasy Television Series Ever Made, From the Sixties to Right Now and Beyond'.padEnd(120, '!'))],
  ['one endless word', card('W'.repeat(120), Array(4).fill('M'.repeat(80)))],
  ['emoji', card('Best Snacks 🍕🍿 of All Time ❤️', ['👩‍🚀 Space', '🇺🇸 Pie', '1️⃣ First', '👍🏽 Good'])],
  ['Arabic and Hebrew', card('أفضل لاعبي كرة القدم في التاريخ (2026) 🏆', ['محمد صلاح', 'Pelé', 'ליונל מסי', 'x'])],
  ['Hindi and Thai', card('सर्वश्रेष्ठ फ़िल्में', ['ภาพยนตร์ที่ดีที่สุดในโลกตลอดกาล', 'शोले'])],
  ['Japanese, Korean and Chinese', card('史上最高のアニメ映画ランキング', ['올드보이', '流浪地球', '臺灣電影'])],
  ['markup', card('<script>alert(1)</script> & "x" \'y\' ]]> <!--', ['</svg>', '&amp;'])],
  ['no entries or category', card('Alone', [], '')],
]

describe('the picture', () => {
  it.each(cards)('draws %s at 1200x630, under 300 KB', (_name, c) => {
    const { png, width, height, pixels } = render(svgOf(c)!)
    expect([width, height]).toEqual([1200, 630])
    expect(png.length).toBeLessThan(300 * 1024)
    // The margins stay empty: nothing runs off the side or into the boxes' edges.
    for (const x of [20, 50, 1150, 1180]) for (let y = 12; y < 630; y += 3) {
      const at = (y * 1200 + x) * 4
      expect([x, y, pixels[at], pixels[at + 1], pixels[at + 2]]).toEqual([x, y, 250, 250, 250])
    }
  })

  it.each(cards)('has only shapes in it for %s, never the text itself', (_name, c) => {
    const svg = svgOf(c)!
    expect(svg.replace(/<\/?(svg|rect|path)( [\w-]+="[^"<>&]*")*\/?>/g, '')).toBe('')
    expect(svg).not.toMatch(/href|style|script|url\(/)
  })

  it('leaves out an entry in a script without a font, and has no picture for such a title', () => {
    expect(wordsOf(card('Films', ['சிறந்த', 'One']), fonts)!.entries.map(t => t.value)).toEqual(['One'])
    expect(wordsOf(card('சிறந்த திரைப்படங்கள்'), fonts)).toBeNull()
    expect(wordsOf(card('\u202E\u0000 \u200B'), fonts)).toBeNull()
  })

  it('names every font file it uses', () => {
    for (const [, c] of cards) {
      const words = wordsOf(c, fonts)!, files = new Set(filesOf(words)), used = new Set<string>()
      draw(words, { shape: (f, t, r) => { used.add(f); return shaper.shape(f, t, r) }, outline: shaper.outline })
      expect([...used].filter(f => !files.has(f))).toEqual([])
    }
  })
})

describe('text', () => {
  const text = (s: string) => new Text(clean(s), fontsFor(s, fonts))
  it('removes direction tricks, control characters, half characters and towers of accents', () => {
    expect(clean('a\u202Eb\u0007c\uD800d\n\t e')).toBe('abcd e')
    expect([...clean('Z' + '\u0337'.repeat(50))].length).toBeLessThanOrEqual(4)
  })
  it('joins Arabic letters, so a word is narrower than its letters apart', () => {
    const word = text('التاريخ').line(shaper).width
    expect(word).toBeLessThan([...'التاريخ'].reduce((n, c) => n + text(c).line(shaper).width, 0))
  })
  it('draws one picture for an emoji made of several', () => expect(text('👩‍🚀').line(shaper).glyphs).toHaveLength(1))
  it('keeps numbers readable inside right-to-left text', () => {
    const { glyphs } = text('אבג 123').line(shaper), digits = text('123').line(shaper).glyphs.map(g => g.glyph)
    expect(glyphs.slice(0, 3).map(g => g.glyph)).toEqual(digits)
  })
  it('never makes a line wider than asked, and says when it cut', () => {
    for (const s of ['The quick brown fox jumps over it', 'W'.repeat(90), '史上最高のアニメ映画ランキング', 'أفضل لاعبي كرة القدم في التاريخ']) {
      const { lines, whole } = text(s).wrap(shaper, 6000, 2)
      for (const l of lines) expect(l.line(shaper).width).toBeLessThanOrEqual(6050)
      expect(lines.at(-1)!.value.endsWith('…')).toBe(!whole)
    }
  })
})

describe('cost', () => {
  it('stays bounded for the worst text allowed', () => {
    // Different characters throughout, all of which a font has.
    const { has } = fonts.find(f => f.lang === 'zh')!
    const all = has.flatMap((first, i) => (i % 2 ? [] : Array.from({ length: has[i + 1] }, (_, n) => first + n))).filter(c => c >= 0x4e00 && c < 0x9fff)
    const many = (from: number) => String.fromCodePoint(...all.filter((_, i) => i % 9 === from).slice(-160))
    const worst = [card(many(0), [1, 2, 3, 4].map(many)), card('🍕'.repeat(160), Array(4).fill('👩‍🚀'.repeat(53)))]
    for (const c of worst) {
      const words = wordsOf(c, fonts)!
      expect(words).not.toBeNull()
      const start = performance.now(), { png } = render(draw(words, shaper))
      const ms = performance.now() - start
      console.log(`worst case: ${Math.round(ms)} ms, ${png.length} bytes`)
      expect(ms).toBeLessThan(3000)
      expect(png.length).toBeLessThan(300 * 1024)
    }
  })
})
