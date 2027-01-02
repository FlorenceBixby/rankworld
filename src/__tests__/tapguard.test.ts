import { describe, expect, it } from 'vitest'
import { LOOK_MS, REPEAT_MS, RESULT_LOOK_MS, STILL_MS, tapGuard } from '@/lib/tapguard'

const setup = () => {
  const g = tapGuard()
  return { ...g, tap: (x: number, y: number, at: number, onEntry = true) => { g.press(x, y, at, at); return !g.stopsTap(onEntry) } }
}

describe('a tap after the page has moved itself', () => {
  it('counts when nothing has moved, however quick', () => {
    const g = setup()
    expect([0, 10, 20].map(at => g.tap(100, 100, at))).toEqual([true, true, true])
  })
  // What people do by accident: 2 to 5 taps, 120 to 450 ms apart, with an answer after 60 to 400 ms.
  it('never counts as part of a double, triple or fivefold tap, by finger or by key', () => {
    for (let gap = 120; gap <= 450; gap += 30) for (let answer = 60; answer <= 400; answer += 20) for (const scroll of [0, 150, 400]) {
      const g = setup(), here = {}, events: [number, () => void][] = []
      const got: boolean[] = [], keys: boolean[] = []
      for (let n = 0; n < 5; n++) events.push([n * gap, () => {
        const moved = n * gap > answer
        const tap = g.tap(100 + n, 100 - n, n * gap)
        if (moved) got.push(tap)
      }])
      for (let at = answer; at <= answer + scroll; at += 16) events.push([at, () => g.moved(at)])
      for (const [, run] of events.sort((a, b) => a[0] - b[0])) run()
      const k = tapGuard()
      const presses: [number, () => void][] = Array.from({ length: 5 }, (_, n) => [n * gap, () => { const stopped = k.stopsKey(n * gap > answer ? here : {}, n * gap); if (n * gap > answer) keys.push(!stopped) }])
      for (const [, run] of [...presses, [answer, () => k.moved(answer, here)] as [number, () => void]].sort((a, b) => a[0] - b[0])) run()
      expect([...got, ...keys].filter(Boolean), `${gap} ms apart, answer ${answer} ms, scroll ${scroll} ms`).toEqual([])
    }
  })
  // What someone does who is quick but looks first.
  it('counts on the same spot 300 ms after the page stopped, by finger or by key', () => {
    for (const [answer, scroll] of [[200, 0], [60, 150], [100, 400], [400, 0], [400, 400]]) {
      const g = setup(), k = tapGuard(), here = {}
      let at = 0
      for (let n = 0; n < 10; n++) {
        expect(g.tap(100, 100, at), `pick ${n}, answer ${answer} ms, scroll ${scroll} ms`).toBe(true)
        expect(k.stopsKey(here, at)).toBe(false)
        for (let t = at + answer; t <= at + answer + scroll; t += 10) { g.moved(t); k.moved(t, here) }
        at += answer + scroll + 300
      }
    }
  })
  it('on the same spot needs both: time to look, and time since the last tap', () => {
    for (const [moved, at, counts] of [
      [1000, 1000 + LOOK_MS - 1, false], [1000, 1000 + LOOK_MS, true],
      [100, REPEAT_MS - 1, false], [100, REPEAT_MS, true],
    ] as const) {
      const g = setup(), k = tapGuard(), here = {}
      g.tap(100, 100, 0); g.moved(moved)
      k.stopsKey({}, 0); k.moved(moved, here)
      expect([g.tap(110, 90, at), !k.stopsKey(here, at)], `moved at ${moved}, pressed at ${at}`).toEqual([counts, counts])
    }
  })
  // The last pick, answered after 100 ms, brings the result with its links under the finger.
  it('on the result needs longer on the same spot, and only there, and only until the next move', () => {
    const second = (at: number, x = 100) => { const g = setup(); g.tap(100, 100, 0); g.moved(100, null, RESULT_LOOK_MS); return g.tap(x, 100, at, false) }
    expect([503, 700, 99 + RESULT_LOOK_MS, 100 + RESULT_LOOK_MS].map(at => second(at))).toEqual([false, false, false, true])
    expect(second(200, 300)).toBe(true)
    const g = setup()
    g.tap(100, 100, 0); g.moved(100, null, RESULT_LOOK_MS); g.moved(200)
    expect(g.tap(100, 100, 503)).toBe(true)
  })
  it('on the result takes a key no longer than anywhere else', () => {
    const g = tapGuard(), share = {}
    g.stopsKey({}, 0); g.moved(100, share, RESULT_LOOK_MS)
    expect(g.stopsKey(share, REPEAT_MS)).toBe(false)
  })
  it('on another spot counts as soon as the page stands still', () => {
    const g = setup()
    g.tap(100, 100, 0)
    g.moved(100)
    expect(g.tap(300, 100, 100 + STILL_MS - 1)).toBe(false)
    expect(g.tap(100, 100, 100 + STILL_MS)).toBe(true)
  })
  it('repeats the tap just before it, not one from before another button was tapped', () => {
    const g = setup()
    g.tap(100, 100, 0, false) // Report in the question
    g.moved(10)
    expect(g.tap(300, 10, 200, false)).toBe(true) // Report on the page
    expect(g.tap(100, 100, 400, false)).toBe(true)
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
    expect(g.tap(100, 100, 5700 + REPEAT_MS)).toBe(true)
  })
  it('made before the page moved, but heard after, counts as too soon', () => {
    const g = tapGuard()
    g.press(100, 100, 0, 0)
    g.moved(500)
    g.press(300, 100, 450, 510)
    expect(g.stopsTap(true)).toBe(true)
  })
  it('doesn’t count when the page moves before the finger is up', () => {
    const g = tapGuard()
    g.press(100, 100, 0, 0)
    g.press(100, 100, 300, 300)
    expect(g.stopsTap(true)).toBe(false)
    g.moved(320)
    expect([g.stopsTap(true), g.stopsTap(false)]).toEqual([true, true])
    g.press(500, 10, 330, 330)
    g.moved(340)
    expect([g.stopsTap(true), g.stopsTap(false)]).toEqual([true, false])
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
  it('holds taps back until it has ended, and the same spot until there was time to look', () => {
    const s = scroll(400)
    s.run(400)
    expect(s.g.tap(300, 100, 400)).toBe(false)
    s.run(500 + STILL_MS + 16)
    expect(s.g.tap(500, 100, s.now())).toBe(true)
    const t = scroll(400)
    t.run(500 + LOOK_MS - 20)
    expect(t.g.tap(100, 100, t.now())).toBe(false)
    const u = scroll(400)
    u.run(500 + LOOK_MS)
    expect(u.g.tap(100, 100, u.now())).toBe(true)
  })
  it('that has ended is told once, also when nothing moved at all', () => {
    for (const moves of [400, 0]) {
      let now = 100, x = 0, told: number[] = []
      const frames: (() => void)[] = [], g = tapGuard()
      g.follow(() => `${x}`, () => now, next => frames.push(next), () => told.push(now))
      while (now < 3000) { now += 16; if (now <= 100 + moves) x += 5; frames.shift()?.() }
      expect(told).toHaveLength(1)
      expect(told[0] - 100 - moves).toBeGreaterThan(180)
      expect(told[0] - 100 - moves).toBeLessThan(230)
    }
  })
  // On a shared bracket the crowd's results load a moment later and push the match of the last pick down.
  it('is no longer followed once the result is there, so what moves the match then adds no time', () => {
    let now = 100, x = 0
    const frames: (() => void)[] = [], g = setup()
    g.follow(() => `${x}`, () => now, next => frames.push(next))
    const run = (to: number) => { while (now < to) { now += 10; frames.shift()?.() } }
    run(300)
    g.tap(100, 100, now)
    run(400)
    x = 50; g.moved(now, null, RESULT_LOOK_MS)
    run(1000)
    x = 200
    run(400 + RESULT_LOOK_MS)
    expect(g.tap(100, 100, now - 1, false)).toBe(false)
    run(now + REPEAT_MS)
    expect(g.tap(100, 100, now, false)).toBe(true)
  })
  it('is followed for a while, not for ever', () => {
    const s = scroll(400), t = scroll(60_000)
    s.run(3000); t.run(3000)
    expect([s.frames.length, t.frames.length]).toEqual([0, 0])
  })
})

describe('a key after the page has moved focus', () => {
  const here = {}, there = {}
  it('counts at once where the visitor has moved on to', () => {
    const g = tapGuard()
    g.stopsKey(there, 0)
    g.moved(100, here)
    expect(g.stopsKey(there, 110)).toBe(false)
  })
  it('counts at once after a tap: it repeats nothing', () => {
    const g = tapGuard()
    g.stopsKey(there, 0)
    g.press(100, 100, 50, 50)
    g.moved(100, here)
    expect(g.stopsKey(here, 110)).toBe(false)
  })
  it('never gets through while it is held down, however long the browser waits to repeat it', () => {
    const g = tapGuard()
    g.stopsKey(there, 0)
    g.moved(100, here)
    for (let at = 900; at < 5000; at += 30) expect(g.stopsKey(here, at, true)).toBe(true)
    expect(g.stopsKey(here, 5100)).toBe(true)
  })
})
