import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

// ItemsStep isn't exported (Next pages may not export extra names), so read the source.
const src = readFileSync(path.join(__dirname, '../../app/create/page.tsx'), 'utf8')
const itemsStep = src.slice(src.indexOf('function ItemsStep'), src.indexOf('function ReviewStep'))

describe('create: add items step on a phone', () => {
  it('lets both columns shrink below the inputs\' default width', () => {
    expect(itemsStep).toContain("gridTemplateColumns: 'repeat(2, minmax(0, 1fr))'")
    expect(itemsStep).toContain('flex: 1, minWidth: 0,')
  })
})

describe('create: review step with one very long word', () => {
  const review = src.slice(src.indexOf('function ReviewStep'))
  it('wraps the title and item names instead of widening the page', () => {
    expect(review).toContain("gridTemplateColumns: 'repeat(2, minmax(0, 1fr))'")
    expect(review).toContain("fontWeight: 700, overflowWrap: 'anywhere' }}>{title}")
    expect(review).toContain("minWidth: 0, overflowWrap: 'anywhere' }}>{item}")
  })
})
