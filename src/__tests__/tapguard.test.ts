import { describe, expect, it } from 'vitest'
import { AGAIN_MS, HOLD_MS, STILL_MS, tapGuard } from '@/lib/tapguard'

const setup = () => {
  const g = tapGuard()
  return { ...g, tap: (x: number, y: number, at: number, onEntry = true) => { g.press(x, y, at, at); return !g.stopsTap(onEntry) } }
}

describe('a tap after the page has moved itself', () => {
  it('counts when nothing has moved, however quick', () => {
    const g = setup()
    expect([0, 10, 20].map(at => g.tap(100, 100, at))).toEqual([true, true, true])
  })
  it('on the same spot counts again only after a moment', () => {
    const g = setup()
    g.tap(100, 100, 0)
    g.moved(100)
    expect(g.tap(110, 90, 100 + HOLD_MS - 1)).toBe(false)
    const h = setup()
    h.tap(100, 100, 0)
    h.moved(100)
    expect(h.tap(100, 100, 100 + HOLD_MS)).toBe(true)
  })
  it('on another spot counts as soon as the page stands still', () => {
    const g = setup()
    g.tap(100, 100, 0)
    g.moved(100)
    expect(g.tap(300, 100, 100 + STILL_MS - 1)).toBe(false)
    expect(g.tap(300, 100, 100 + STILL_MS)).toBe(true)
  })
  it('on something that isn’t an entry is only held back on the same spot', () => {
    const g = setup()
    g.tap(100, 100, 0)
    g.moved(100)
    expect(g.tap(300, 100, 110, false)).toBe(true)
    const h = setup()
    h.tap(100, 100, 0)
    h.moved(100)
    expect(h.tap(100, 100, 110, false)).toBe(false)
  })
  it('never gets through by tapping on and on, and does after a pause', () => {
    const g = setup()
    g.tap(100, 100, 0)
    g.moved(100)
    for (let at = 300; at < 6000; at += 300) expect(g.tap(100, 100, at), `${at}`).toBe(false)
    expect(g.tap(100, 100, 5700 + 300 + AGAIN_MS)).toBe(true)
  })
  it('made before the page moved, but heard after, counts as too soon', () => {
    const g = tapGuard()
    g.press(100, 100, 0, 0)
    g.moved(500)
    g.press(300, 100, 450, 510)
    expect(g.stopsTap(true)).toBe(true)
  })
})

describe('a scroll', () => {
  const scroll = (moves: number) => {
    let now = 100, x = 0
    const frames: (() => void)[] = [], g = setup()
    g.tap(100, 100, 0)
    g.moved(now)
    g.follow(() => `${x}`, () => now, next => frames.push(next))
    const run = (to: number) => { while (now < to) { now += 16; if (now <= 100 + moves) x += 5; frames.shift()?.() } }
    return { g, run, frames, now: () => now }
  }
  it('holds taps back until it has ended, and the same spot a moment longer', () => {
    const s = scroll(400)
    s.run(400)
    expect(s.g.tap(300, 100, 400)).toBe(false)
    s.run(500 + STILL_MS + 16)
    expect(s.g.tap(300, 100, s.now())).toBe(true)
    const t = scroll(400)
    t.run(1100)
    expect(t.g.tap(100, 100, t.now())).toBe(false)
    t.run(500 + HOLD_MS + AGAIN_MS + 20)
    expect(t.g.tap(100, 100, t.now())).toBe(true)
  })
  it('is followed for a while, not for ever', () => {
    const s = scroll(400), t = scroll(60_000)
    s.run(3000); t.run(3000)
    expect([s.frames.length, t.frames.length]).toEqual([0, 0])
  })
})

describe('a key after the page has moved focus', () => {
  const here = {}, there = {}
  it('is held back on what got focus, for the same time', () => {
    const g = tapGuard()
    expect(g.stopsKey(here, 0)).toBe(false)
    g.moved(100, here)
    expect(g.stopsKey(here, 300)).toBe(true)
    expect(g.stopsKey(here, 100 + HOLD_MS)).toBe(false)
  })
  it('counts at once where the visitor has moved on to', () => {
    const g = tapGuard()
    g.moved(100, here)
    expect(g.stopsKey(there, 110)).toBe(false)
  })
  it('never gets through while it is held down', () => {
    const g = tapGuard()
    g.moved(100, here)
    for (let at = 130; at < 5000; at += 30) expect(g.stopsKey(here, at)).toBe(true)
  })
})
