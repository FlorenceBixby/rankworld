// Text to outlines. Titles and entries are written by strangers, in any language. HarfBuzz joins and
// places the letters, so Arabic, Hindi and emoji come out right, and what reaches the picture is only
// outlines: no text of theirs is ever part of the SVG.
import bidiFactory from 'bidi-js'

export interface Font {
  file: string
  kind: 'text' | 'emoji' | 'script'
  /** Set on the Chinese, Japanese and Korean fonts. */
  lang?: string
  /** The characters it has, as runs: first, how many, first, how many. */
  has: number[]
}

/** Shapes a run in one font, at 1000 units to the font size. */
export interface Shaper {
  shape(file: string, text: string, rtl: boolean): { glyph: number; advance: number; dx: number; dy: number }[]
  /** The glyph's outline as SVG path data, y pointing up. */
  outline(file: string, glyph: number): string
}

const bidi = bidiFactory()
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })
const words = new Intl.Segmenter('en', { granularity: 'word' })
const EMOJI = /\p{RI}|\uFE0F|\p{Emoji_Presentation}/u
/** Joiners and variation marks: they change their neighbours and are never drawn themselves. */
const SILENT = /[\u200C\u200D\uFE0E\uFE0F]/
/** Scripts written without spaces: a line may end between two words. */
const NO_SPACES = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u
const RTL = /[\p{sc=Arabic}\p{sc=Hebrew}]/u

/** One line of plain text: no control or direction characters, no half characters, no towers of accents. */
export function clean(s: string): string {
  return s
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}]/gu, '')
    .replace(/(?![\u200C\u200D])\p{Cf}/gu, '')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .trim()
}

function has(font: Font, char: number): boolean {
  const runs = font.has
  let low = 0, high = runs.length / 2 - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (char < runs[mid * 2]) high = mid - 1
    else if (char >= runs[mid * 2] + runs[mid * 2 + 1]) low = mid + 1
    else return true
  }
  return false
}

/** Japanese, Korean and Chinese share characters but draw some differently, so the card's own language goes first. */
export function fontsFor(all: string, fonts: Font[]): Font[] {
  const lang = /[\p{sc=Hiragana}\p{sc=Katakana}]/u.test(all) ? 'ja' : /\p{sc=Hangul}/u.test(all) ? 'ko' : 'zh'
  return [...fonts.filter(f => !f.lang), ...fonts.filter(f => f.lang === lang), ...fonts.filter(f => f.lang && f.lang !== lang)]
}

interface Part { value: string; width: number; letters?: { value: string; width: number }[] }

/** Text with a font chosen for every character. */
export class Text {
  /** What is drawn: the text, without symbols that no font has. */
  value = ''
  /** False when a letter or digit has no font. The text would read wrong, so it isn't used. */
  ok = true
  readonly rtl: boolean
  private at: Font[] = [] // the font for each UTF-16 unit of value

  /** `value` must come from clean(). */
  constructor(value: string, private fonts: Font[], private tracking = 0, rtl?: boolean) {
    for (const { segment } of graphemes.segment(value)) {
      const order = EMOJI.test(segment) ? [...fonts].sort((a, b) => Number(b.kind === 'emoji') - Number(a.kind === 'emoji')) : fonts
      let kept = ''
      let first: Font | undefined
      for (const char of segment) {
        // Accents and joiners stay in the font of the letter they belong to when it has them.
        const font = SILENT.test(char) ? first : [first, ...order].find(f => f && has(f, char.codePointAt(0)!))
        if (!font) {
          // An odd accent on a Latin letter can go; in other scripts the marks are part of the word.
          if (/[\p{L}\p{N}]/u.test(char) || (/\p{M}/u.test(char) && first?.kind === 'script')) this.ok = false
          continue
        }
        first ??= font
        kept += char
        for (let i = 0; i < char.length; i++) this.at.push(font)
      }
      this.value += kept
    }
    if (!this.value.trim()) this.ok = false
    this.rtl = rtl ?? RTL.test(/\p{L}/u.exec(this.value)?.[0] ?? '')
  }

  get files(): string[] { return [...new Set(this.at.map(f => f.file))] }

  private like(value: string) { return new Text(value, this.fonts, this.tracking, this.rtl) }

  /** The glyphs of one line from left to right, and its width, in thousandths of the font size. */
  line(shaper: Shaper) {
    const { levels } = bidi.getEmbeddingLevels(this.value, this.rtl ? 'rtl' : 'ltr')
    const runs: { from: number; to: number; level: number; font: Font }[] = []
    for (let i = 0; i < this.value.length; i++) {
      const last = runs.at(-1)
      if (last && last.level === levels[i] && last.font === this.at[i]) last.to = i + 1
      else runs.push({ from: i, to: i + 1, level: levels[i], font: this.at[i] })
    }
    // Unicode's rule L2: from the highest level down, turn round every stretch at that level or above.
    for (let level = Math.max(0, ...levels); level > 0; level--) {
      for (let i = 0; i < runs.length; i++) {
        let end = i
        while (end < runs.length && runs[end].level >= level) end++
        if (end > i) runs.splice(i, end - i, ...runs.slice(i, end).reverse())
        i = end
      }
    }
    const glyphs: { file: string; glyph: number; x: number; y: number; emoji: boolean }[] = []
    let width = 0
    for (const { from, to, level, font } of runs) {
      for (const g of shaper.shape(font.file, this.value.slice(from, to), level % 2 === 1)) {
        if (g.glyph) glyphs.push({ file: font.file, glyph: g.glyph, x: width + g.dx, y: g.dy, emoji: font.kind === 'emoji' })
        width += g.advance + (font.kind === 'text' && g.advance ? this.tracking : 0)
      }
    }
    return { glyphs, width }
  }

  private pieces?: Part[]

  /** The parts a line may end after, with their widths. Measured once, for every size. */
  private measured(shaper: Shaper): Part[] {
    if (this.pieces) return this.pieces
    const parts: string[] = ['']
    let before = ''
    for (const { segment } of words.segment(this.value)) {
      if (/\s$/.test(before) || (NO_SPACES.test(before) && /^[\p{L}\p{N}]/u.test(segment))) parts.push('')
      parts[parts.length - 1] += segment
      before = segment
    }
    return (this.pieces = parts.filter(Boolean).map(value => ({ value, width: this.like(value).line(shaper).width })))
  }

  /**
   * Breaks the text into lines no wider than `width` thousandths. `whole` is false when it had to end
   * in "…", `split` is true when a word had to be broken.
   */
  wrap(shaper: Shaper, width: number, maxLines: number): { lines: Text[]; whole: boolean; split: boolean } {
    const lines = ['']
    let used = 0, split = false
    const add = (value: string, w: number) => {
      if (lines.at(-1) && used + w > width) { lines.push(''); used = 0 }
      lines[lines.length - 1] += value
      used += w
    }
    for (const part of this.measured(shaper)) {
      if (part.width <= width) { add(part.value, part.width); continue }
      split = true
      part.letters ??= [...graphemes.segment(part.value)].map(({ segment }) => ({ value: segment, width: this.like(segment).line(shaper).width }))
      for (const letter of part.letters) add(letter.value, letter.width)
    }
    const whole = lines.length <= maxLines
    const shown = lines.slice(0, maxLines).map(l => this.like(l.trimEnd()))
    if (!whole) shown[maxLines - 1] = this.cut(shaper, width, lines[maxLines - 1] + lines[maxLines])
    return { lines: shown, whole, split }
  }

  private cut(shaper: Shaper, width: number, value: string): Text {
    const letters = [...graphemes.segment(value)].map(s => s.segment)
    let fits = 0
    for (let low = 0, high = letters.length; low <= high;) { // binary search for the most letters that fit
      const mid = (low + high) >> 1
      if (this.like(`${letters.slice(0, mid).join('').trimEnd()}…`).line(shaper).width <= width) { fits = mid; low = mid + 1 } else high = mid - 1
    }
    return this.like(`${letters.slice(0, fits).join('').trimEnd()}…`)
  }
}
