import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { advanceTeam, createBracket } from '@/lib/bracket'
import { sendPick, type PickInput } from '@/lib/pickflow'
import { endSave, fetchLatest, forgot, keepRead, keepSaved, latestOf, noAnswer, readAfterBurst, saveInTurn, startSave, watchSaved, withTimeLimit } from '@/lib/pickui'
import type { BracketData } from '@/lib/types'

const fresh = createBracket('Letters', 'Other', 8, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
const first = (matchIdx: number, which: 'top' | 'bottom' = 'top'): PickInput => ({ side: 'left', round: 0, matchIdx, winner: fresh.left[0][matchIdx][which]! })
const make = (b: BracketData, p: PickInput) => advanceTeam(b, p.side, p.round, p.matchIdx, p.winner)
const allButFinal = (() => {
  let b = fresh
  for (const side of ['left', 'right'] as const) for (const [r, m] of [[0, 0], [0, 1], [1, 0]]) b = advanceTeam(b, side, r, m, b[side][r][m].top!)
  return b
})()
const final = (which: 'top' | 'bottom'): PickInput => ({ side: 'finals', round: 0, matchIdx: 0, winner: allButFinal.finals[which]! })

/** A site where the test says when each pick gets there and when its answer gets back. */
function site(start: BracketData) {
  const picks: { land: () => void; answer: () => void; lose: () => void }[] = []
  const s = {
    data: start,
    picks,
    reads: 0,
    read: async () => Response.json({ bracket: { data: s.data } }),
    fetch: (async (_url: unknown, init?: RequestInit) => {
      if (init?.method !== 'PUT') {
        s.reads++
        return Promise.race([s.read(), new Promise<Response>((_, fail) => init?.signal?.addEventListener('abort', () => fail(new Error('gave up'))))])
      }
      return new Promise<Response>((done, fail) => {
        init.signal?.addEventListener('abort', () => fail(new Error('gave up')))
        let answer = Response.json({}, { status: 500 })
        picks.push({
          land: () => { s.data = make(s.data, JSON.parse(String(init.body))); answer = Response.json({ ok: true, bracket: s.data }) },
          answer: () => done(answer),
          lose: () => fail(new TypeError('off')),
        })
      })
    }) as typeof fetch,
  }
  return s
}

/** The bracket page without React: the same calls in the same order (the last test holds the page to them). */
function page(arrived: BracketData, s: ReturnType<typeof site>) {
  const p = { shown: latestOf(arrived), changes: 0, news: vi.fn(), refused: 0, dropped: 0, leave: () => {}, readOnReturn: () => {}, pick: async (_: PickInput): Promise<void> => {} }
  const taps: PickInput[] = []
  const stops = [
    watchSaved(arrived, data => { p.shown = data; p.changes++ }),
    readAfterBurst(arrived, '/x', p.news, withTimeLimit(s.fetch)),
  ]
  p.leave = () => stops.forEach(stop => stop())
  p.readOnReturn = () => {
    const shownNow = latestOf(arrived)
    void fetchLatest('/x', shownNow, data => keepRead(arrived, shownNow, data), s.fetch)
  }
  p.pick = pick => saveInTurn(taps, pick, { changed: () => {}, refused: () => { p.refused++ }, dropped: () => { p.dropped++ } }, async pick => {
    try {
      const number = startSave(arrived)
      const out = await sendPick({ url: '/x', pick, verified: true, takeToken: async () => null, freshToken: async () => null, fetchFn: withTimeLimit(s.fetch) })
      if (out.kind === 'saved' && out.bracket) keepSaved(arrived, out.bracket, number)
      else if (out.kind === 'failed' && out.unanswered) noAnswer(arrived)
      return out.kind === 'saved'
    } finally {
      endSave(arrived)
    }
  })
  return p
}

let arrived: BracketData
beforeEach(() => { vi.useFakeTimers(); arrived = structuredClone(fresh) })
afterEach(() => { expect(vi.getTimerCount()).toBe(0); vi.useRealTimers() })
const settle = () => vi.advanceTimersByTimeAsync(0)

/** One pick made, the page left and brought back, and a second pick made before the first has its answer. */
async function twoPicks(s: ReturnType<typeof site>, one: PickInput, two: PickInput) {
  const before = page(arrived, s)
  void before.pick(one)
  before.leave()
  const now = page(arrived, s)
  void now.pick(two)
  await settle()
  return now
}

describe('picks on their way to the site together', () => {
  it.each([['the later pick’s answer comes first', [1, 0]], ['the earlier pick’s answer comes first', [0, 1]]])(
    'shows what is saved when the site got them in another order: %s', async (_name, answers) => {
      const s = site(fresh), now = await twoPicks(s, first(0), first(1))
      s.picks[1].land()
      s.picks[0].land()
      for (const i of answers) { expect(s.reads).toBe(0); s.picks[i].answer(); await settle() }
      expect(s.reads).toBe(1)
      expect(now.shown).toEqual(s.data)
      expect([now.shown.left[0][0].winner?.name, now.shown.left[0][1].winner?.name]).toEqual(['A', 'C'])
      expect(now.news).toHaveBeenCalledTimes(1)
    })

  it('shows the champion the site has', async () => {
    arrived = structuredClone(allButFinal)
    const s = site(arrived), now = await twoPicks(s, final('top'), final('bottom'))
    s.picks[1].land()
    s.picks[0].land()
    s.picks[1].answer()
    await settle()
    expect(now.shown.champion?.name).toBe('E')
    s.picks[0].answer()
    await settle()
    expect(now.shown.champion?.name).toBe('A')
    expect(now.news.mock.calls.map(([was, is]) => [was.champion.name, is.champion.name])).toEqual([['E', 'A']])
  })

  it('reads once and says nothing when only the answers changed places', async () => {
    const s = site(fresh), now = await twoPicks(s, first(0), first(1))
    s.picks[0].land()
    s.picks[1].land()
    s.picks[1].answer()
    await settle()
    const { shown, changes } = now
    s.picks[0].answer()
    await settle()
    expect(s.reads).toBe(1)
    expect(now.shown).toBe(shown)
    expect(now.changes).toBe(changes)
    expect(now.news).not.toHaveBeenCalled()
  })

  it('reads once for three picks, after the last answer', async () => {
    const s = site(fresh), now = await twoPicks(s, first(0), first(1))
    now.leave()
    const last = page(arrived, s)
    void last.pick({ side: 'right', round: 0, matchIdx: 0, winner: fresh.right[0][0].top! })
    await settle()
    for (const i of [2, 0, 1]) s.picks[i].land()
    for (const i of [1, 2, 0]) { expect(s.reads).toBe(0); s.picks[i].answer(); await settle() }
    await vi.advanceTimersByTimeAsync(120_000)
    expect(s.reads).toBe(1)
    expect(last.shown).toEqual(s.data)
    expect(last.shown.right[0][0].winner?.name).toBe('E')
  })

  it('keeps a pick saved while the read was on its way', async () => {
    const s = site(fresh), now = await twoPicks(s, first(0), first(1))
    let bring = () => {}
    s.read = () => { const { data } = s; return new Promise(done => { bring = () => done(Response.json({ bracket: { data } })) }) }
    s.picks[1].land(); s.picks[0].land()
    s.picks[1].answer(); s.picks[0].answer()
    await settle()
    void now.pick({ side: 'right', round: 0, matchIdx: 0, winner: fresh.right[0][0].top! })
    await settle()
    s.picks[2].land(); s.picks[2].answer()
    await settle()
    bring()
    await settle()
    expect(now.shown).toEqual(s.data)
    expect(now.shown.right[0][0].winner?.name).toBe('E')
    expect(s.reads).toBe(1) // that pick was alone, so it asks for nothing
  })
})

describe('a read that brings nothing', () => {
  it.each<[string, (data: BracketData) => Promise<Response>]>([
    ['is refused', async () => Response.json({}, { status: 500 })],
    ['is lost', async () => { throw new TypeError('off') }],
    ['is not a bracket', async () => new Response('<h1>')],
    ['takes too long', data => new Promise(done => setTimeout(() => done(Response.json({ bracket: { data } })), 30_000))],
  ])('leaves the page as it is when it %s', async (_name, read) => {
    const s = site(fresh), now = await twoPicks(s, first(0), first(1))
    s.read = () => read(s.data)
    s.picks[1].land(); s.picks[0].land()
    s.picks[1].answer(); await settle()
    const { shown } = now
    s.picks[0].answer()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(s.reads).toBe(1)
    expect(now.shown).toBe(shown)
    expect(now.news).not.toHaveBeenCalled()
  })
})

describe('a pick that got no answer', () => {
  const E: PickInput = { side: 'right', round: 0, matchIdx: 0, winner: fresh.right[0][0].top! }
  it.each([['the connection failed', false], ['20 seconds passed', true]])('counts as on its way with the next one: %s', async (_name, slow) => {
    const s = site(fresh), now = page(arrived, s)
    void now.pick(first(0))
    await settle()
    if (slow) await vi.advanceTimersByTimeAsync(20_000)
    else s.picks[0].lose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(s.reads).toBe(0) // no later pick, no read
    void now.pick(first(1))
    await settle()
    s.picks[1].land()
    s.picks[0].land() // it gets there after all
    expect(s.reads).toBe(0)
    s.picks[1].answer()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(s.reads).toBe(1)
    expect(now.shown).toEqual(s.data)
    expect(now.shown.left[0][0].winner?.name).toBe('A')
    // Only the next one: after that a pick is on its own again.
    void now.pick(E)
    await settle()
    s.picks[2].land(); s.picks[2].answer()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(s.reads).toBe(1)
  })
  it('still counts when the page was left and brought back in between', async () => {
    const s = site(fresh), before = page(arrived, s)
    void before.pick(first(0))
    await settle()
    before.leave()
    s.picks[0].lose()
    await settle()
    const now = page(arrived, s)
    void now.pick(first(1))
    await settle()
    s.picks[1].land(); s.picks[0].land(); s.picks[1].answer()
    await settle()
    expect(s.reads).toBe(1)
    expect(now.shown).toEqual(s.data)
  })
  it('is told apart from one the site refused, and says the same as before', async () => {
    const send = (fetchFn: typeof fetch) => sendPick({ url: '/x', pick: first(0), verified: true, takeToken: async () => null, freshToken: async () => null, fetchFn })
    expect(await send((async () => { throw new TypeError('off') }) as typeof fetch)).toEqual({
      kind: 'failed', message: 'That pick didn’t save. Check your connection and try again.', retryable: true, tokenSpent: false, unanswered: true,
    })
    for (const status of [400, 429, 500]) expect(await send((async () => Response.json({}, { status })) as typeof fetch), String(status)).not.toHaveProperty('unanswered')
  })
})

describe('the read on return and the read after a burst, when no pick got its answer', () => {
  const one = make(fresh, first(0)), all = make(one, first(1))
  type Read = { bring: () => Promise<void>; fail: () => Promise<void> }
  /** The site has one pick when the page comes back, and has `then` by the time the burst is over. */
  async function twoReads(then: BracketData) {
    const s = site(fresh), reads: Read[] = []
    s.read = () => {
      const { data } = s
      return new Promise((done, lost) => reads.push({
        bring: async () => { done(Response.json({ bracket: { data } })); await settle() },
        fail: async () => { lost(new TypeError('off')); await settle() },
      }))
    }
    const before = page(arrived, s)
    void before.pick(first(0))
    before.leave()
    await settle()
    const now = page(arrived, s)
    s.data = one
    now.readOnReturn()
    void now.pick(first(1))
    await settle()
    s.data = then
    s.picks[0].lose(); s.picks[1].lose()
    await settle()
    expect(reads).toHaveLength(2)
    return { now, onReturn: reads[0], afterBurst: reads[1] }
  }
  it('both work, the read on return comes first: shows everything', async () => {
    const { now, onReturn, afterBurst } = await twoReads(all)
    await onReturn.bring()
    expect(now.shown).toEqual(one)
    await afterBurst.bring()
    expect(now.shown).toEqual(all)
    expect(now.news.mock.calls).toEqual([[one, all]])
  })
  it('both work, the read on return comes last: shows everything', async () => {
    const { now, onReturn, afterBurst } = await twoReads(all)
    await afterBurst.bring()
    await onReturn.bring()
    expect(now.shown).toEqual(all)
    expect(now.changes).toBe(1)
  })
  it.each([['first', true], ['last', false]])('only the read on return works, and comes %s: shows what it brought', async (_name, early) => {
    const { now, onReturn, afterBurst } = await twoReads(all)
    if (early) { await onReturn.bring(); await afterBurst.fail() }
    else { await afterBurst.fail(); await onReturn.bring() }
    expect(now.shown).toEqual(one)
  })
  it.each([['first', true], ['last', false]])('only the read after the burst works, the other fails %s: shows everything', async (_name, early) => {
    const { now, onReturn, afterBurst } = await twoReads(all)
    if (early) { await onReturn.fail(); await afterBurst.bring() }
    else { await afterBurst.bring(); await onReturn.fail() }
    expect(now.shown).toEqual(all)
  })
  it('both bring the same: changes the page once', async () => {
    const { now, onReturn, afterBurst } = await twoReads(one)
    await onReturn.bring()
    await afterBurst.bring()
    expect(now.shown).toEqual(one)
    expect([now.changes, now.news.mock.calls.length]).toEqual([1, 0])
  })
  it('the site is back to what the page first showed: so is the page', async () => {
    const { now, onReturn, afterBurst } = await twoReads(fresh)
    await onReturn.bring()
    await afterBurst.bring()
    expect(now.shown).toEqual(fresh)
  })
  it.each([['in order', [1, 2]], ['the other way round', [2, 1]]])('two reads after bursts, %s: shows what the newer one brought', async (_name, order) => {
    const s = site(fresh), bring: (() => void)[] = [], now = page(arrived, s)
    s.read = () => { const { data } = s; return new Promise(done => bring.push(() => done(Response.json({ bracket: { data } })))) }
    for (const [i, state] of [fresh, one, all].entries()) {
      void now.pick(first(i % 2))
      await settle()
      s.data = state
      s.picks[i].lose()
      await settle()
    }
    expect(bring).toHaveLength(2)
    for (const i of order) { bring[i - 1](); await settle() }
    expect(now.shown).toEqual(all)
  })
})

describe('ending a save', () => {
  it('without having started one does nothing, and doesn’t upset the count', async () => {
    const s = site(fresh)
    page(arrived, s)
    endSave(arrived)
    startSave(arrived)
    endSave(arrived)
    endSave(arrived) // one too many
    startSave(arrived)
    startSave(arrived)
    endSave(arrived)
    await settle()
    expect(s.reads).toBe(0)
    endSave(arrived)
    endSave(arrived)
    await settle()
    expect(s.reads).toBe(1)
  })
})

describe('leaving the page and coming back', () => {
  it('does not ask when the last answer comes while the page is away', async () => {
    const s = site(fresh), now = await twoPicks(s, first(0), first(1))
    now.leave()
    for (const i of [1, 0]) { s.picks[i].land(); s.picks[i].answer() }
    await settle()
    expect(s.reads).toBe(0)
    // Back again: the next pick is on its own.
    const back = page(arrived, s)
    void back.pick({ side: 'right', round: 0, matchIdx: 0, winner: fresh.right[0][0].top! })
    await settle()
    s.picks[2].land(); s.picks[2].answer()
    await settle()
    expect(s.reads).toBe(0)
  })

  it('does not use what a read brings after the page was left', async () => {
    const s = site(fresh), now = await twoPicks(s, first(0), first(1))
    let bring = () => {}
    s.read = () => new Promise(done => { bring = () => done(Response.json({ bracket: { data: s.data } })) })
    s.picks[1].land(); s.picks[0].land()
    s.picks[1].answer(); s.picks[0].answer()
    await settle()
    now.leave()
    const kept = latestOf(arrived), back = page(arrived, s)
    bring()
    await settle()
    expect(s.reads).toBe(1)
    expect(latestOf(arrived)).toBe(kept)
    expect(back.changes).toBe(0)
    expect(now.news).not.toHaveBeenCalled()
  })
})

describe('an answer without the picks made before', () => {
  const one = make(fresh, first(0)), two = make(one, first(1))
  it('is noticed', () => expect(forgot(one, make(fresh, first(1)))).toBe(true))
  it('is not seen in a first pick, a next one, the last one, or one that brings more than was shown', () => {
    expect(forgot(fresh, one)).toBe(false)
    expect(forgot(one, two)).toBe(false)
    expect(forgot(allButFinal, make(allButFinal, final('top')))).toBe(false)
    expect(forgot(fresh, two)).toBe(false)
  })
})

describe('an ordinary pick', () => {
  it('asks for nothing more, however many follow one another', async () => {
    const s = site(fresh), now = page(arrived, s)
    for (const [i, pick] of [first(0), first(1)].entries()) {
      void now.pick(pick)
      await settle()
      s.picks[i].land(); s.picks[i].answer()
      await vi.advanceTimersByTimeAsync(60_000)
    }
    expect(now.shown).toEqual(s.data)
    expect(s.reads).toBe(0)
  })
  it('asks for nothing more when it is refused', async () => {
    const s = site(fresh), now = page(arrived, s)
    void now.pick(first(0))
    await settle()
    s.picks[0].answer()
    await vi.advanceTimersByTimeAsync(60_000)
    expect([s.reads, now.changes]).toEqual([0, 0])
  })
  it('is sent alone when more are tapped quickly; they follow in turn, and nothing more is asked', async () => {
    const s = site(fresh), now = page(arrived, s)
    for (const pick of [first(0), first(1), first(1, 'bottom'), first(0, 'bottom')]) void now.pick(pick)
    await settle()
    expect([s.picks.length, now.refused]).toEqual([1, 1])
    for (const i of [0, 1]) { s.picks[i].land(); s.picks[i].answer(); await settle() }
    await vi.advanceTimersByTimeAsync(60_000)
    expect([s.picks.length, s.reads, now.dropped]).toEqual([2, 0, 0])
    expect(now.shown).toEqual(s.data)
    expect(now.shown.left[0].map(m => m.winner?.name)).toEqual(['A', 'D'])
  })
  it('that fails holds back those tapped after it', async () => {
    const s = site(fresh), now = page(arrived, s)
    for (const pick of [first(0), first(1)]) void now.pick(pick)
    await settle()
    s.picks[0].lose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect([s.picks.length, now.dropped, now.changes]).toEqual([1, 1, 0])
  })
})

describe('the page', () => {
  const client = readFileSync(path.join(__dirname, '../components/BracketPageClient.tsx'), 'utf8')
  it('ends every save, whatever happens to it, after its answer was kept', () => {
    const save = client.slice(client.indexOf('const number = startSave('), client.indexOf('const retryPick'))
    expect(client.match(/startSave\(initialBracket\)/g)).toHaveLength(1)
    expect(client.match(/endSave\(initialBracket\)/g)).toHaveLength(1)
    expect(client).toMatch(/try \{\n\s*const number = startSave\(initialBracket\)\n/)
    expect(save).toMatch(/setCanRetry\(out\.retryable\)\n\s*return false\n\s*\} finally \{\n\s*endSave\(initialBracket\)\n\s*\}\n\s*\}, \[/)
    expect(save).not.toContain('catch')
  })
  it('notes a save that got no answer', () => {
    expect(client.match(/if \(out\.unanswered\) noAnswer\(initialBracket\)/g)).toHaveLength(1)
  })
  it('stops listening when it is left, and gives up on a slow read', () => {
    expect(client).toMatch(/useEffect\(\(\) => readAfterBurst\(initialBracket, `\/api\/brackets\/\$\{bracketId\}`, [\s\S]{0,600}?, withTimeLimit\(fetch\)\), \[initialBracket, bracketId\]\)/)
  })
  it('moves focus on to a slot when the panel it was in goes away', () => {
    expect(client).toContain('if (!is.champion && panelRef.current?.contains(document.activeElement)) retriedByKey.current = true')
  })
  it('names a new champion once, and only while it is the champion', () => {
    expect(client).toContain('if (is.champion?.id !== was.champion?.id) setNewChampion(is.champion)')
    expect(client.match(/data-testid="new-champion"/g)).toHaveLength(1)
    expect(client).toMatch(/<div role="status" className="sr-only" data-testid="new-champion">\{newChampion && newChampion\.id === bracket\.champion\?\.id && `Champion: \$\{newChampion\.name\}`\}<\/div>/)
  })
})
