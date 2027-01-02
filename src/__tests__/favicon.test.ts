import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const file = (name: string) => readFileSync(path.join(__dirname, '../../public', name))
const isPng = (b: Buffer) => b.subarray(1, 4).toString('ascii') === 'PNG'

// Browsers and iPhones ask for these two addresses on their own, so no page has to link them.
describe('icons asked for by name', () => {
  it('favicon.ico holds the usual sizes', () => {
    const ico = file('favicon.ico')
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1])
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
      const entry = 6 + 16 * i
      const image = ico.subarray(ico.readUInt32LE(entry + 12)).subarray(0, ico.readUInt32LE(entry + 8))
      expect(isPng(image)).toBe(true)
      expect(image.readUInt32BE(16)).toBe(ico[entry])
      return ico[entry]
    })
    expect(sizes).toEqual([16, 32, 48])
  })

  it('apple-touch-icon.png is 180 by 180', () => {
    const png = file('apple-touch-icon.png')
    expect(isPng(png)).toBe(true)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
  })
})
