import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { readFileSync } from 'fs'
import path from 'path'
import { advanceTeam, createBracket } from '@/lib/bracket'
import { settlePending } from '@/lib/focus'
import { announce, fetchLatest, focusPanel, focusWasLost, holdWhileSaving, keepRead, keepSaved, latestOf, mayBeStale, oneAtATime, sendReport, showAfter, startRead, startSave, watchSaved, withTimeLimit } from '@/lib/pickui'
import { sendPick } from '@/lib/pickflow'
import ChampionPanel from '@/components/ChampionPanel'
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
  it('is said at once, politely', () => {
    expect(client).toMatch(/busy: \(\) => setBusyMsg\(/)
    expect(client).toMatch(/<div role="status" className="sr-only" data-testid="busy-msg">\{busyMsg\}<\/div>/)
  })
  it('shows the slot being saved as busy, and no other', () => {
    const saving = { side: 'left' as const, round: 0, matchIdx: 0, winner: fresh.left[0][0].top! }
    const html = render(h(BracketView, { bracket: fresh, onPick: () => {}, saving }))
    expect([...html.matchAll(/aria-busy="true"/g)]).toHaveLength(1)
    expect(html).toMatch(/aria-label="Pick A, saving" aria-busy="true"/)
    // The visible words, run together as they stand, are part of the label.
    const slot = html.match(/aria-label="Pick A, saving"[^>]*>([\s\S]*?)<\/div>/)![1].replace(/<[^>]+>/g, '')
    expect(slot).toBe('A Saving…')
  })
})

describe('a bracket brought back by Back and Forward', () => {
  it('shows what was saved since it first arrived', () => {
    const arrived = structuredClone(fresh)
    expect(latestOf(arrived)).toBe(arrived)
    keepSaved(arrived, decided, startSave(arrived))
    expect(latestOf(arrived)).toBe(decided)
  })
  it('leaves a newly fetched copy alone', () => {
    const newer = structuredClone(fresh)
    expect(latestOf(newer)).toBe(newer)
    expect(client).toContain('useState<BracketData>(() => latestOf(initialBracket))')
  })
})

describe('the champion, without group labels', () => {
  it('is what describes Share result', () => {
    const html = render(h(ChampionPanel, { champion: 'Rocky', copied: false, onShare: () => {} }))
    const id = html.match(/aria-describedby="([^"]+)"[^>]*>Share result</)?.[1]
    expect(id).toBeTruthy()
    expect(html).toMatch(new RegExp(`id="${id}"[^>]*>🏆 Champion: Rocky<`))
  })
  it('gets focus on its first button once the last pick is in', () => {
    const calls: unknown[] = []
    const button = { focus: (o: unknown) => calls.push(['focus', o]) }
    focusPanel({ scrollIntoView: (o: unknown) => calls.push(['scroll', o]), querySelector: (q: string) => q === 'button' ? button : null } as unknown as HTMLElement)
    expect(calls).toEqual([['scroll', { block: 'nearest' }], ['focus', { preventScroll: true }]])
    expect(client).toContain('focusPanel(panelRef.current)')
  })
})

describe('one save, from the tap to the answer', () => {
  const steps = () => {
    const log: string[] = []
    return { log, on: { start: () => log.push('saving'), busy: () => log.push('busy'), done: () => log.push('clear') } }
  }
  it('clears the saving sign and lets the next tap in', async () => {
    const gate = oneAtATime(), { log, on } = steps()
    await holdWhileSaving(gate, on, async () => { await holdWhileSaving(gate, on, async () => { log.push('ran twice') }) })
    await holdWhileSaving(gate, on, async () => { log.push('next ran') })
    expect(log).toEqual(['saving', 'busy', 'clear', 'saving', 'next ran', 'clear'])
  })
  it('does the same when the save throws', async () => {
    const gate = oneAtATime(), { log, on } = steps()
    await expect(holdWhileSaving(gate, on, async () => { throw new Error('no') })).rejects.toThrow('no')
    expect(log).toEqual(['saving', 'clear'])
    expect(gate.enter()).toBe(true)
  })
  it('is what the page uses, and the sign reaches the bracket', () => {
    expect(client).toMatch(/holdWhileSaving\(gate\.current, \{/)
    expect(client).toContain('start: () => setSaving(pick),')
    expect(client).toContain("done: () => { setSaving(null); setBusyMsg('') },")
    expect(client).toContain('useEffect(() => showAfter(setShownSaving, saving), [saving])')
    expect(client).toContain('<BracketView bracket={bracket} onPick={handlePick} saving={shownSaving} />')
  })
  it('shows the sign only after 300 ms, and drops it at once', () => {
    vi.useFakeTimers()
    const shown: (string | null)[] = []
    showAfter(v => shown.push(v), 'A')
    vi.advanceTimersByTime(299)
    expect(shown).toEqual([])
    vi.advanceTimersByTime(1)
    showAfter(v => shown.push(v), null)
    expect(shown).toEqual(['A', null])
    showAfter(v => shown.push(v), 'B')()
    vi.runAllTimers()
    expect(shown).toEqual(['A', null])
  })
})

describe('a pick request that gets no answer', () => {
  const pick = { side: 'left' as const, round: 0, matchIdx: 0, winner: fresh.left[0][0].top! }
  const stuck = (_url: unknown, init?: RequestInit) => new Promise<Response>((_, fail) => init?.signal?.addEventListener('abort', () => fail(new Error('aborted'))))
  const stuckBody = async (_url: unknown, init?: RequestInit) => new Response(new ReadableStream({
    start(c) { init?.signal?.addEventListener('abort', () => c.error(new Error('aborted'))) },
  }))
  it.each([['no answer', stuck], ['an answer that stops half way', stuckBody]])('gives up after 20 seconds: %s', async (_name, server) => {
    vi.useFakeTimers()
    const done = vi.fn()
    const out = sendPick({ url: '/x', pick, verified: true, takeToken: async () => null, freshToken: async () => null, fetchFn: withTimeLimit(server as typeof fetch) }).then(o => { done(); return o })
    await vi.advanceTimersByTimeAsync(19_999)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await expect(out).resolves.toMatchObject({ kind: 'failed', retryable: true, message: expect.stringMatching(/didn.t save.*try again/i) })
  })
  it('passes a quick answer through, and is what the page uses', async () => {
    const res = await withTimeLimit((async () => new Response('{"ok":true}', { status: 201 })) as typeof fetch)('/x')
    expect([res.status, await res.json()]).toEqual([201, { ok: true }])
    expect(client).toContain('fetchFn: withTimeLimit(fetch)')
  })
})

describe('a bracket page that may be behind', () => {
  it('hears of a save that lands after it was brought back', () => {
    const arrived = structuredClone(fresh)
    const heard = vi.fn()
    const stop = watchSaved(arrived, heard)
    keepSaved(arrived, decided, startSave(arrived))
    expect(heard).toHaveBeenCalledWith(decided)
    stop()
    keepSaved(arrived, fresh, startSave(arrived))
    expect(heard).toHaveBeenCalledTimes(1)
    expect(client).toContain('return watchSaved(initialBracket, setBracket)')
    expect(client).toContain('keepSaved(initialBracket, out.bracket, number)')
  })
  it('asks again if it was shown before, or the browser came back to it', () => {
    const arrived = structuredClone(fresh)
    expect(mayBeStale(arrived, 'navigate')).toBe(false)
    expect(mayBeStale(arrived, 'navigate')).toBe(true)
    expect(mayBeStale(structuredClone(fresh), 'back_forward')).toBe(true)
    expect(mayBeStale(structuredClone(fresh), 'reload')).toBe(false)
    expect(client).toContain('if (!mayBeStale(initialBracket, ')
  })
  it('takes a newer copy from the site, and only a different one', async () => {
    const site = (data: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify({ bracket: { data } }), { status }))
    const got = vi.fn()
    const newer = site(decided)
    await fetchLatest('/x', fresh, got, newer as unknown as typeof fetch)
    expect(newer).toHaveBeenCalledWith('/x', { cache: 'no-store' })
    expect(got).toHaveBeenCalledWith(decided)
    await fetchLatest('/x', fresh, got, site(fresh) as unknown as typeof fetch)
    await fetchLatest('/x', fresh, got, site(decided, 500) as unknown as typeof fetch)
    await fetchLatest('/x', fresh, got, (async () => { throw new Error('off') }) as typeof fetch)
    expect(got).toHaveBeenCalledTimes(1)
  })
})

describe('the Report button', () => {
  const answer = (status: number) => (async () => new Response('{}', { status })) as typeof fetch
  it('counts a report only when the site accepted it', async () => {
    expect(await sendReport('/x', answer(200))).toBe(true)
    for (const status of [404, 429, 500]) expect(await sendReport('/x', answer(status)), String(status)).toBe(false)
    expect(await sendReport('/x', (async () => { throw new Error('off') }) as typeof fetch)).toBe(false)
  })
  it('says when it did not send, and stays usable', () => {
    expect(client).toMatch(/if \(await sendReport\([^\n]*\)\) setReported\(true\)\n\s*else setReportFailed\(true\)/)
    expect(client).toContain('That didn’t send. Try again.')
  })
})

describe('answers that arrive out of order', () => {
  const one = advanceTeam(fresh, 'left', 0, 0, fresh.left[0][0].top!)
  const two = advanceTeam(one, 'left', 0, 1, one.left[0][1].top!)
  it('never puts an older bracket over a newer one', () => {
    const arrived = structuredClone(fresh), heard = vi.fn()
    watchSaved(arrived, heard)
    const slow = startSave(arrived), quick = startSave(arrived)
    keepSaved(arrived, two, quick)
    expect(keepSaved(arrived, one, slow)).toBe(false)
    expect(latestOf(arrived)).toBe(two)
    expect(heard.mock.calls).toEqual([[two]])
  })
  it('takes the slow answer when the newer pick was refused', () => {
    const arrived = structuredClone(fresh)
    const slow = startSave(arrived)
    startSave(arrived) // refused: nothing kept
    expect(keepSaved(arrived, one, slow)).toBe(true)
    expect(latestOf(arrived)).toBe(one)
  })
  it('is what the page uses: a save is numbered before it is sent', () => {
    expect(client).toMatch(/const number = startSave\(initialBracket\)\n\s*try \{\n\s*const out = await sendPick/)
    expect(client).toMatch(/if \(out\.bracket && keepSaved\(initialBracket, out\.bracket, number\)\)/)
  })
})

describe('the read on return from history', () => {
  const one = advanceTeam(fresh, 'left', 0, 0, fresh.left[0][0].top!)
  const two = advanceTeam(one, 'left', 0, 1, one.left[0][1].top!)
  it('does not replace a pick saved while it was on its way', () => {
    const arrived = structuredClone(fresh), shown = latestOf(arrived), number = startRead(arrived)
    keepSaved(arrived, two, startSave(arrived))
    keepRead(arrived, shown, one, number)
    expect(latestOf(arrived)).toBe(two)
  })
  it('does not turn away a slower save that was still on its way', () => {
    const arrived = structuredClone(fresh)
    const slow = startSave(arrived)
    keepRead(arrived, latestOf(arrived), one, startRead(arrived))
    expect(latestOf(arrived)).toBe(one)
    expect(keepSaved(arrived, two, slow)).toBe(true)
  })
  it('is what the page does with what it reads', () => {
    expect(client).toContain('data => keepRead(initialBracket, shownNow, data, number), fetch)')
  })
})

describe('a keyboard pick while the bracket changes under it', () => {
  const pressed = {}, other = {}
  it('keeps waiting while the pressed slot can still be picked', () => {
    expect(settlePending({ el: pressed, at: 0 }, [pressed, other], 100)).toBe('wait')
  })
  it('moves on once it cannot, and gives up after 30 seconds', () => {
    expect(settlePending({ el: pressed, at: 0 }, [other], 100)).toBe('move')
    expect(settlePending({ el: pressed, at: 0 }, [pressed], 30_001)).toBe('drop')
    expect(view).toContain('settlePending(pending, all, Date.now())')
  })
})
