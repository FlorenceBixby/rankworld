import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

// MatchSlot isn't exported, so read the source and the stylesheet.
const read = (p: string) => readFileSync(path.join(__dirname, '../..', p), 'utf8')
const view = read('src/components/BracketView.tsx')
const slot = view.slice(view.indexOf('function MatchSlot'), view.indexOf('function ChampCol'))
const css = read('app/globals.css')

describe('matchup slots react to hover and press', () => {
  it('carries the class the stylesheet targets', () => {
    expect(slot).toContain('className="match-slot"')
  })

  it('highlights only pickable slots, and only where there is a real hover', () => {
    expect(css).toMatch(/@media \(hover: hover\) \{\s*\.match-slot\[role="button"\]:hover \{[^}]*border-color:[^;}]*!important/)
  })

  it('shows a pressed state, which is what a touch screen gets', () => {
    expect(css).toMatch(/\.match-slot\[role="button"\]:active \{[^}]*background:[^;}]*!important/)
  })

  it('moves only when the visitor allows motion', () => {
    expect(slot).not.toContain('whileHover')
    expect(css).toMatch(/prefers-reduced-motion: no-preference\) and \(hover: hover\) \{\s*\.match-slot\[role="button"\]:hover \{ transform/)
  })
})
