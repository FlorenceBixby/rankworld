import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { readFileSync } from 'fs'
import path from 'path'
import { advanceTeam, createBracket } from '@/lib/bracket'
import { announce, focusWasLost, keepSaved, latestOf, oneAtATime } from '@/lib/pickui'
import BracketView from '@/components/BracketView'
import BracketPageClient from '@/components/BracketPageClient'

const fresh = createBracket('Letters', 'Other', 8, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
const decided = (() => {
  let b = fresh
  for (const side of ['left', 'right'] as const) {
    for (const [r, m] of [[0, 0], [0, 1], [1, 0]]) b = advanceTeam(b, side, r, m, b[side][r][m].top!)
  }
  return advanceTeam(b, 'finals', 0, 0, b.finals.top!)
})()
const client = readFileSync(path.join(__dirname, '../components/BracketPageClient.tsx'), 'utf8')
const view = readFileSync(path.join(__dirname, '../components/BracketView.tsx'), 'utf8')

afterEach(() => { vi.useRealTimers() })

describe('focus after a pick fails again', () => {
  it('goes back to Try again only if it was not moved somewhere else', () => {
    const body = {}
    expect(focusWasLost(body, body)).toBe(true)
    expect(focusWasLost(null, body)).toBe(true)
    expect(focusWasLost({}, body)).toBe(false)
    expect(client).toMatch(/focusWasLost\(document\.activeElement, document\.body\)\) retryRef\.current\?\.focus\(\)/)
  })
})

describe('the next matchup, said to a screen reader', () => {
  it('empties the region first, so the same words are heard again', () => {
    vi.useFakeTimers()
    const heard: string[] = []
    for (let i = 0; i < 2; i++) {
      announce(t => heard.push(t), 'C vs D')
      vi.runAllTimers()
    }
    expect(heard).toEqual(['', 'C vs D', '', 'C vs D'])
    expect(view).toContain('return announce(setNext,')
  })
  it('drops words that a newer pick has replaced', () => {
    vi.useFakeTimers()
    const heard: string[] = []
    announce(t => heard.push(t), 'old')()
    vi.runAllTimers()
    expect(heard).toEqual([''])
  })
})

describe('the champion', () => {
  it('is named once: by the panel that takes focus, not by a status too', () => {
    const html = render(h(BracketPageClient, { initialBracket: decided, bracketId: 'x', shareToken: 'y' }))
    expect(html).toContain('role="group" aria-label="Champion: A"')
    expect(html).not.toMatch(/role="status"[^>]*>Champion: A</)
  })
  it('breaks a long name inside the bracket', () => {
    const html = render(h(BracketView, { bracket: decided, onPick: () => {} }))
    expect(html).toMatch(/class="champion-in" style="[^"]*overflow-wrap:anywhere/)
  })
})

describe('a tap while a pick is saving', () => {
  it('is turned away until the save is over', () => {
    const gate = oneAtATime()
    expect(gate.enter()).toBe(true)
    expect(gate.enter()).toBe(false)
    gate.leave()
    expect(gate.enter()).toBe(true)
  })
  it('is said once, politely', () => {
    expect(client).toMatch(/if \(!gate\.current\.enter\(\)\) \{ setBusyMsg\(/)
    expect(client).toMatch(/<div role="status" className="sr-only" data-testid="busy-msg">\{busyMsg\}<\/div>/)
  })
  it('shows the slot being saved as busy, and no other', () => {
    const saving = { side: 'left' as const, round: 0, matchIdx: 0, winner: fresh.left[0][0].top! }
    const html = render(h(BracketView, { bracket: fresh, onPick: () => {}, saving }))
    expect([...html.matchAll(/aria-busy="true"/g)]).toHaveLength(1)
    expect(html).toMatch(/aria-label="Pick A" aria-busy="true"/)
    expect(html).toContain('Saving…')
  })
})

describe('a bracket brought back by Back and Forward', () => {
  it('shows what was saved since it first arrived', () => {
    const arrived = structuredClone(fresh)
    expect(latestOf(arrived)).toBe(arrived)
    keepSaved(arrived, decided)
    expect(latestOf(arrived)).toBe(decided)
  })
  it('leaves a newly fetched copy alone', () => {
    const newer = structuredClone(fresh)
    expect(latestOf(newer)).toBe(newer)
    expect(client).toContain('useState<BracketData>(() => latestOf(initialBracket))')
  })
})
