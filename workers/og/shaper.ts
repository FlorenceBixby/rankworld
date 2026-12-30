import type { Shaper } from './text'

/**
 * The part of harfbuzzjs that is used. It stays at 0.3.6: later versions make wasm while they run,
 * for their callbacks, and Workers don't allow that.
 */
export interface HarfBuzz {
  createBlob(bytes: ArrayBuffer): unknown
  createFace(blob: unknown, index: number): unknown
  createFont(face: unknown): { setScale(x: number, y: number): void; glyphToPath(glyph: number): string }
  createBuffer(): {
    addText(text: string): void
    guessSegmentProperties(): void
    setDirection(direction: 'ltr' | 'rtl'): void
    /** Glyph, advance and offset of each. */
    json(): { g: number; ax: number; dx: number; dy: number }[]
    destroy(): void
  }
  shape(font: unknown, buffer: unknown): void
}

/** Keeps every font it is given: there are 17, 15 MB in all, and its memory holds 64. */
export function makeShaper(hb: HarfBuzz) {
  const fonts = new Map<string, ReturnType<HarfBuzz['createFont']>>()
  return {
    has: (file: string) => fonts.has(file),
    add(file: string, bytes: ArrayBuffer) {
      if (fonts.has(file)) return
      const font = hb.createFont(hb.createFace(hb.createBlob(bytes), 0))
      font.setScale(1000, 1000)
      fonts.set(file, font)
    },
    shape(file: string, text: string, rtl: boolean) {
      const buffer = hb.createBuffer()
      try {
        buffer.addText(text)
        buffer.guessSegmentProperties()
        buffer.setDirection(rtl ? 'rtl' : 'ltr')
        hb.shape(fonts.get(file), buffer)
        return buffer.json().map(g => ({ glyph: g.g, advance: g.ax, dx: g.dx, dy: g.dy }))
      } finally {
        buffer.destroy()
      }
    },
    outline: (file: string, glyph: number) => fonts.get(file)!.glyphToPath(glyph),
  } satisfies Shaper & Record<string, unknown>
}
