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
  // The openGraph block: from its opening line to the closing brace at the same indent.
  const openGraph = (file: string) => read(file).match(/^( +)openGraph: \{\n[\s\S]*?^\1\},/m)?.[0]
  it.each(['app/layout.tsx', 'app/page.tsx', 'app/browse/page.tsx'])(
    '%s puts the image in openGraph',
    (file) => expect(openGraph(file)).toContain('images: [OG_IMAGE]'),
  )

  // Drawn by workers/og. Its card comes from cardOf(), which decides who has one (ogcard.test.ts).
  it('gives a bracket page its own picture, or the site one when it has no card', () => {
    const page = read('app/b/[token]/page.tsx')
    expect(page).toContain('const card = cardOf(row, data)')
    expect(page).toMatch(/const image = card\n +\? \{ url: cardPath\(row\.share_token, card\), .*alt: cardAlt\(card\) \}\n +: OG_IMAGE/)
    expect(openGraph('app/b/[token]/page.tsx')).toContain('images: [image]')
    expect(page).toMatch(/twitter: \{ card: 'summary_large_image', .*images: \[image\] \}/)
  })

  it('asks for the large card on X', () => {
    expect(read('app/layout.tsx')).toContain("card: 'summary_large_image'")
    expect(read('app/b/[token]/page.tsx')).toContain("card: 'summary_large_image'")
  })
})
