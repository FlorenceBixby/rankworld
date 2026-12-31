import { describe, it, expect, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { advanceTeam, createBracket } from '@/lib/bracket'
import { MATCH_H, PAIR_GAP, SLOT_GAP, columnHeight, finalCentre, matchTop } from '@/lib/bracketlayout'
import { mayTakeAlong, saveInTurn } from '@/lib/pickui'
import type { PickInput } from '@/lib/pickflow'
import BracketPageClient from '@/components/BracketPageClient'

const read = (file: string) => readFileSync(path.join(__dirname, '../..', file), 'utf8')
const fresh = createBracket('Letters', 'Other', 8, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
const one = advanceTeam(fresh, 'left', 0, 0, fresh.left[0][0].top!)
const page = (bracket = fresh) => render(h(BracketPageClient, { initialBracket: bracket, bracketId: 'x', shareToken: 'y' }))

describe('where the matches stand', () => {
  const centre = (round: number, i: number) => matchTop(round, i) + MATCH_H / 2
  it('leaves more room between two matches than inside one', () => {
    expect([SLOT_GAP, PAIR_GAP]).toEqual([4, 16])
    expect(matchTop(0, 0)).toBe(0)
    expect(matchTop(0, 1) - matchTop(0, 0) - MATCH_H).toBe(PAIR_GAP)
  })
  it.each([8, 16, 32, 64])('puts each match half way between the two it comes from, and the final level with them: %i', size => {
    const rounds = Math.log2(size) - 1
    for (let r = 1; r < rounds; r++) for (let i = 0; i < size / 4 / 2 ** r; i++) {
      expect(centre(r, i)).toBe((centre(r - 1, 2 * i) + centre(r - 1, 2 * i + 1)) / 2)
    }
    expect(finalCentre(rounds)).toBe(centre(rounds - 1, 0))
    expect(finalCentre(rounds) * 2).toBe(columnHeight(rounds))
    expect(columnHeight(rounds)).toBe(matchTop(0, size / 4 - 1) + MATCH_H)
  })
})

describe('taps made while a pick is saving', () => {
  const pick = (matchIdx: number, which: 'top' | 'bottom' = 'top'): PickInput => ({ side: 'left', round: 0, matchIdx, winner: fresh.left[0][matchIdx][which]! })
  const right: PickInput = { side: 'right', round: 0, matchIdx: 0, winner: fresh.right[0][0].top! }
  const names = (taps: PickInput[]) => taps.map(t => t.winner.name).join('')
  const setup = () => {
    const taps: PickInput[] = [], sent: string[] = [], answers: ((ok: boolean) => void)[] = []
    const on = { changed: vi.fn((t: PickInput[]) => names(t)), refused: vi.fn(), dropped: vi.fn() }
    const tap = (p: PickInput) => saveInTurn(taps, p, on, q => { sent.push(q.winner.name); return new Promise<boolean>(done => answers.push(done)) })
    return { taps, sent, on, tap, answer: async (ok = true) => { answers.shift()!(ok); await new Promise(r => setTimeout(r)) } }
  }
  it('are saved one after another, in the order they were made', async () => {
    const s = setup()
    for (const p of [pick(0), pick(1), right]) void s.tap(p)
    expect(s.sent).toEqual(['A'])
    await s.answer(); await s.answer()
    expect(s.sent).toEqual(['A', 'C', 'E'])
    await s.answer()
    expect(s.taps).toEqual([])
    expect(s.on.changed.mock.results.map(r => r.value)).toEqual(['A', 'AC', 'ACE', 'CE', 'E', ''])
    expect([s.on.refused.mock.calls.length, s.on.dropped.mock.calls.length]).toEqual([0, 0])
    void s.tap(pick(0))
    expect(s.sent).toHaveLength(4)
  })
  it('on the same entry count once; on the other entry of the match being saved, the visitor is told', async () => {
    const s = setup()
    for (const p of [pick(0), pick(0)]) void s.tap(p)
    expect(s.on.refused).not.toHaveBeenCalled()
    void s.tap(pick(0, 'bottom'))
    expect(s.on.refused).toHaveBeenCalledTimes(1)
    await s.answer()
    expect(s.sent).toEqual(['A'])
  })
  it('in a match still waiting its turn: the last one counts', async () => {
    const s = setup()
    for (const p of [pick(0), pick(1), pick(1, 'bottom')]) void s.tap(p)
    await s.answer()
    expect(s.sent).toEqual(['A', 'D'])
    expect(s.on.refused).not.toHaveBeenCalled()
  })
  it('are not sent after a pick that failed, and that is said', async () => {
    const s = setup()
    for (const p of [pick(0), pick(1)]) void s.tap(p)
    await s.answer(false)
    expect(s.sent).toEqual(['A'])
    expect(s.taps).toEqual([])
    expect(s.on.dropped).toHaveBeenCalledTimes(1)
  })
  it('never get stuck when a save throws', async () => {
    const taps: PickInput[] = [], on = { changed: () => {}, refused: () => {}, dropped: () => {} }
    await expect(saveInTurn(taps, pick(0), on, async () => { throw new Error('no') })).rejects.toThrow('no')
    expect(taps).toEqual([])
  })
  it('are shown as saving, and said out loud on screen when not counted', () => {
    const client = read('src/components/BracketPageClient.tsx')
    expect(client).toMatch(/saveInTurn\(taps\.current, pick, \{/)
    expect(page()).toMatch(/role="status" data-testid="busy-msg"/)
  })
})

describe('taking the visitor to the next match', () => {
  it('only when nothing to pick is on screen, no finger is down and they have not moved the page since', () => {
    expect(mayTakeAlong({ openOnScreen: false, fingers: 0, movedSince: false })).toBe(true)
    expect(mayTakeAlong({ openOnScreen: true, fingers: 0, movedSince: false })).toBe(false)
    expect(mayTakeAlong({ openOnScreen: false, fingers: 1, movedSince: false })).toBe(false)
    expect(mayTakeAlong({ openOnScreen: false, fingers: 0, movedSince: true })).toBe(false)
  })
})

describe('the line for a first-time visitor', () => {
  it('is there until the first pick', () => {
    expect(page()).toContain('Tap the one you like better.')
    expect(page(one)).not.toContain('Tap the one you like better.')
  })
})

describe('Report', () => {
  it('asks once before it sends, in a named dialog', () => {
    const html = page(), id = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)?.[1]
    expect(id).toBeTruthy()
    expect(html).toMatch(new RegExp(`id="${id}"[^>]*>Report this bracket\\?<`))
    expect(html).toMatch(/data-testid="report-send"[^>]*>Report</)
    expect(html).toMatch(/data-testid="report-cancel"[^>]*>Cancel</)
  })
})

describe('on a phone', () => {
  it('a double tap never zooms', () => {
    const rule = read('app/globals.css').replace(/\/\*[\s\S]*?\*\//g, '').match(/([^{}]+)\{ touch-action: manipulation; \}/)?.[1] ?? ''
    for (const s of ['a', 'button', 'input', 'summary', 'label', '.match-slot', '[role="button"]']) expect(rule.split(',').map(x => x.trim())).toContain(s)
  })
  it('nothing hides the scrolling that the layout no longer needs', () => {
    expect(read('src/components/BracketView.tsx')).not.toMatch(/overflowY/)
  })
})

describe('framer-motion', () => {
  it('is gone, with the files only it used', () => {
    expect(read('package.json')).not.toContain('framer-motion')
    expect(read('package-lock.json')).not.toContain('framer-motion')
    for (const f of ['Bracket', 'BracketColumn', 'TeamSlot']) expect(existsSync(path.join(__dirname, '../components', `${f}.tsx`)), f).toBe(false)
  })
})
