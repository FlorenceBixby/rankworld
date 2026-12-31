// Prepares assets/ for the Worker: the fonts as plain TTF (HarfBuzz can't read WOFF2), which
// characters each has, and a copy of the site's own picture. Run it before wrangler: npm run assets.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import wawoff from 'wawoff2'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, 'assets')

// In order of preference: the first font that has a character draws it. Chinese, Japanese and
// Korean share characters, so `lang` lets the Worker put the right one of those first.
const FONTS = [
  ...['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext', 'vietnamese', 'extra'].map(s => ['inter', s, 800]),
  ['noto-sans-arabic', 'arabic', 700],
  ['noto-sans-hebrew', 'hebrew', 700],
  ['noto-sans-devanagari', 'devanagari', 700],
  ['noto-sans-thai', 'thai', 700],
  ['noto-emoji', 'emoji', 700],
  ['noto-sans-jp', 'japanese', 700, 'ja'],
  ['noto-sans-kr', 'korean', 700, 'ko'],
  ['noto-sans-sc', 'chinese-simplified', 700, 'zh'],
  ['noto-sans-sc', 'extra', 700, 'zh'],
]

function tablesOf(b) {
  const tables = {}
  for (let i = 0; i < b.readUInt16BE(4); i++) {
    const at = 12 + i * 16
    tables[b.toString('latin1', at, at + 4)] = b.readUInt32BE(at + 8)
  }
  return tables
}

/** Every character the font has. */
function charactersOf(b, cmap) {
  const found = new Set()
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const at = cmap + b.readUInt32BE(cmap + 8 + i * 8), format = b.readUInt16BE(at)
    if (format === 12) {
      for (let g = 0; g < b.readUInt32BE(at + 12); g++) {
        const [start, end] = [0, 4].map(o => b.readUInt32BE(at + 16 + g * 12 + o))
        for (let c = start; c <= end; c++) found.add(c)
      }
    } else if (format === 4) {
      const n = b.readUInt16BE(at + 6)
      for (let s = 0; s < n; s += 2) {
        const end = b.readUInt16BE(at + 14 + s), start = b.readUInt16BE(at + 16 + n + s)
        const delta = b.readUInt16BE(at + 16 + 2 * n + s), where = at + 16 + 3 * n + s, offset = b.readUInt16BE(where)
        for (let c = start; c <= end && c < 0xffff; c++) {
          const raw = offset ? b.readUInt16BE(where + offset + (c - start) * 2) : c
          const glyph = offset && !raw ? 0 : (raw + delta) & 0xffff
          if (glyph) found.add(c)
        }
      }
    }
  }
  return found
}

/** The characters a font has, as runs: first, how many, first, how many. */
function runsOf(b, cmap) {
  const runs = []
  for (const c of [...charactersOf(b, cmap)].sort((x, y) => x - y)) {
    if (runs.length && runs.at(-2) + runs.at(-1) === c) runs[runs.length - 1]++
    else runs.push(c, 1)
  }
  return runs
}

mkdirSync(join(out, 'fonts'), { recursive: true })
const list = []
let bytes = 0
for (const [pkg, subset, weight, lang] of FONTS) {
  const name = `${pkg}-${subset}-${weight}-normal`
  const ttf = Buffer.from(await wawoff.decompress(readFileSync(join(here, 'node_modules/@fontsource', pkg, 'files', `${name}.woff2`))))
  const tables = tablesOf(ttf)
  writeFileSync(join(out, 'fonts', `${name}.ttf`), ttf)
  bytes += ttf.length
  list.push({ file: `/fonts/${name}.ttf`, kind: { inter: 'text', 'noto-emoji': 'emoji' }[pkg] ?? 'script', lang, has: runsOf(ttf, tables.cmap) })
}
writeFileSync(join(out, 'fonts.json'), JSON.stringify(list))
copyFileSync(join(here, '../../public/og.png'), join(out, 'og.png'))
console.log(`${list.length} fonts, ${bytes} bytes`)
