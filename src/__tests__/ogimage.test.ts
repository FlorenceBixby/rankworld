import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { OG_IMAGE } from '@/lib/site'

const root = path.join(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

describe('link preview image', () => {
  it('is a PNG in public/ that matches the size the pages declare', () => {
    const png = readFileSync(path.join(root, 'public', OG_IMAGE.url))
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(OG_IMAGE.width)
    expect(png.readUInt32BE(20)).toBe(OG_IMAGE.height)
    expect([OG_IMAGE.width, OG_IMAGE.height]).toEqual([1200, 630])
    expect(png.length).toBeLessThan(300 * 1024)
  })

  // A page's openGraph replaces the layout's, so each one has to name the image itself.
  it.each(['app/layout.tsx', 'app/page.tsx', 'app/browse/page.tsx', 'app/b/[token]/page.tsx'])(
    '%s puts the image in openGraph',
    (file) => {
      // The openGraph block: from its opening line to the closing brace at the same indent.
      const block = read(file).match(/^( +)openGraph: \{\n[\s\S]*?^\1\},/m)?.[0]
      expect(block).toContain('images: [OG_IMAGE]')
    },
  )

  it('asks for the large card on X', () => {
    expect(read('app/layout.tsx')).toContain("card: 'summary_large_image'")
    expect(read('app/b/[token]/page.tsx')).toContain("card: 'summary_large_image'")
  })
})
