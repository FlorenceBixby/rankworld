import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

// ItemsStep isn't exported (Next pages may not export extra names), so read the source.
const src = readFileSync(path.join(__dirname, '../../app/create/page.tsx'), 'utf8')
const itemsStep = src.slice(src.indexOf('function ItemsStep'), src.indexOf('function ReviewStep'))

describe('create: add items step on a phone', () => {
  it('lets both columns shrink below the inputs\' default width', () => {
    expect(itemsStep).toContain('className="create-items"')
    expect(itemsStep).not.toContain('gridTemplateColumns')
    expect(itemsStep).toContain('flex: 1, minWidth: 0,')
  })

  it('shows one column on a phone and two on wider screens', () => {
    const css = readFileSync(path.join(__dirname, '../../app/globals.css'), 'utf8')
    expect(css).toMatch(/\.create-items \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
    expect(css).toMatch(/@media \(max-width: 560px\) \{ \.create-items \{ grid-template-columns: minmax\(0, 1fr\)/)
    // the phone rule only wins if it comes after the two-column rule
    expect(css.indexOf('@media (max-width: 560px) { .create-items')).toBeGreaterThan(css.indexOf('\n.create-items {'))
  })

  it('uses 16px text in both inputs, so iOS does not zoom on focus', () => {
    const sizes = [...src.matchAll(/<input[\s\S]*?\/>/g)].map(m => m[0].match(/fontSize: (\d+)/)?.[1])
    expect(sizes).toEqual(['16', '16'])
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

describe('create: loads without the animation library', () => {
  it('has no framer-motion, so the first step is visible before scripts run', () => {
    expect(src).not.toContain('framer-motion')
    expect(src).not.toMatch(/opacity:\s*0\s*[,}]/)
  })
})

describe('create: first step before scripts run', () => {
  const css = readFileSync(path.join(__dirname, '../../app/globals.css'), 'utf8')

  it('slides in without fading, so the step is never hidden', () => {
    const keyframes = css.split('\n').find(l => l.startsWith('@keyframes create-step-in'))
    expect(keyframes).toContain('translateX')
    expect(keyframes).not.toContain('opacity')
  })

  it('keeps a title typed before the page was ready', () => {
    const setup = src.slice(src.indexOf('function SetupStep'), src.indexOf('function ItemsStep'))
    expect(setup).toContain('setTitle(titleRef.current.value)')
    expect(setup).toContain('ref={titleRef}')
  })
})
