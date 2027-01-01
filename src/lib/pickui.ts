// Small rules for the bracket page, kept apart from React so they can be tested.
import type { BracketData, Team } from '@/lib/types'
import type { PickInput } from '@/lib/pickflow'

/** A button that went away and came back takes focus again only if nothing else has it. */
export function focusWasLost(active: unknown, body: unknown): boolean {
  return !active || active === body
}

/** Empties a live region before filling it, so the same words twice are heard twice. Returns a cancel. */
export function announce(set: (text: string) => void, text: string): () => void {
  set('')
  if (!text) return () => {}
  const timer = setTimeout(() => set(text), 100)
  return () => clearTimeout(timer)
}

/** Lets one save run at a time: enter() says no while one is running. */
export function oneAtATime() {
  let running = false
  return {
    enter: () => running ? false : (running = true),
    leave: () => { running = false },
  }
}

/**
 * Saves picks one at a time, in the order they were tapped. `taps` holds the one being saved and those
 * waiting, and is always emptied. In a match that is still waiting the last tap counts; one on the other
 * entry of the match being saved is refused, because that pick is on its way. After a pick that failed
 * the waiting ones are dropped, so Try again and its message stay about that pick.
 */
export async function saveInTurn(
  taps: PickInput[],
  pick: PickInput,
  on: { changed: (taps: PickInput[]) => void; refused: () => void; dropped: () => void },
  save: (pick: PickInput) => Promise<boolean>,
) {
  const at = taps.findIndex(t => t.side === pick.side && t.round === pick.round && t.matchIdx === pick.matchIdx)
  if (at === 0) return taps[0].winner.id === pick.winner.id ? undefined : on.refused()
  if (at > 0) taps[at] = pick
  else taps.push(pick)
  on.changed([...taps])
  if (taps.length > 1) return
  while (taps.length) {
    let saved = false
    try {
      saved = await save(taps[0])
    } finally {
      const waiting = taps.length - 1
      taps.splice(0, saved ? 1 : taps.length)
      if (!saved && waiting) on.dropped()
      on.changed([...taps])
    }
  }
}

/** Who has been picked in this match, if anyone. */
export function pickedIn(bracket: BracketData, { side, round, matchIdx }: Omit<PickInput, 'winner'>): Team | null {
  return (side === 'finals' ? bracket.finals : bracket[side][round]?.[matchIdx])?.winner ?? null
}

/** Whether a save's answer is missing picks that were on screen. A match that is decided can't be opened again here, so then the site no longer knows the visitor. */
export function forgot(shown: BracketData, answer: BracketData): boolean {
  const all = (b: BracketData) => [...b.left.flat(), ...b.right.flat(), b.finals]
  const now = all(answer)
  return all(shown).some((m, i) => m.winner && !now[i]?.winner)
}

/** Whether to bring the next match on screen after a pick. A visitor who is moving the page is left alone. */
export function mayTakeAlong({ openOnScreen, fingers, movedSince }: { openOnScreen: boolean; fingers: number; movedSince: boolean }): boolean {
  return !openOnScreen && fingers === 0 && !movedSince
}

/** Clears a passing message after a while. Returns a cancel. */
export function goesAway(shown: unknown, clear: () => void, ms = 6000): () => void {
  if (!shown) return () => {}
  const timer = setTimeout(clear, ms)
  return () => clearTimeout(timer)
}

/** Shows a value only once it has lasted, so a quick save doesn't flicker; clearing is at once. */
export function showAfter<T>(set: (value: T | null) => void, value: T | null, ms = 300): () => void {
  if (value === null) { set(null); return () => {} }
  const timer = setTimeout(() => set(value), ms)
  return () => clearTimeout(timer)
}

/** Gives up on a request, its body included, that takes longer than this. */
export function withTimeLimit(fetchFn: typeof fetch, ms = 20_000): typeof fetch {
  return async (url, init) => {
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), ms)
    try {
      const res = await fetchFn(url, { ...init, signal: stop.signal })
      const body = await res.arrayBuffer()
      return new Response(res.status === 204 || res.status === 304 ? null : body, res)
    } finally {
      clearTimeout(timer)
    }
  }
}

/** The last pick is made far from the champion panel, so the panel is brought up and takes focus. */
export function focusPanel(panel: HTMLElement | null): void {
  panel?.scrollIntoView({ block: 'nearest' })
  panel?.querySelector('button')?.focus({ preventScroll: true })
}

/** True only when the site accepted the report. */
export async function sendReport(url: string, fetchFn: typeof fetch): Promise<boolean> {
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'other' }),
    })
    return res.ok
  } catch {
    return false
  }
}

// Back and Forward can bring a page back with the data it first arrived with. What was saved after
// that is kept here, by that data, so a newly fetched copy is never replaced.
const savedSince = new WeakMap<BracketData, { data: BracketData; number: number }>()
const started = new WeakMap<BracketData, number>()
const watching = new WeakMap<BracketData, Set<(saved: BracketData) => void>>()
function keep(arrived: BracketData, data: BracketData, number: number): void {
  savedSince.set(arrived, { data, number })
  watching.get(arrived)?.forEach(on => on(data))
}

// Saves without an answer yet, and whether any were on their way together. Those can reach the site in
// another order than they were made, and then no answer is sure to hold all of them.
const unanswered = new WeakMap<BracketData, { count: number; together: boolean; late?: boolean }>()
const readers = new WeakMap<BracketData, () => void>()

/** Numbers a save as it starts, so that answers arriving out of order can be told apart. */
export function startSave(arrived: BracketData): number {
  const { count, late } = unanswered.get(arrived) ?? { count: 0 }
  unanswered.set(arrived, { count: count + 1, together: count > 0 || !!late })
  const number = (started.get(arrived) ?? 0) + 1
  started.set(arrived, number)
  return number
}
/** Keeps a save's answer unless a later save's answer is already kept. */
export function keepSaved(arrived: BracketData, saved: BracketData, number: number): boolean {
  if (number < (savedSince.get(arrived)?.number ?? 0)) return false
  keep(arrived, saved, number)
  return true
}
/** Notes that a save got no answer. It may still reach the site, so the next save counts as on its way together with it. */
export function noAnswer(arrived: BracketData): void {
  const saves = unanswered.get(arrived)
  if (saves) saves.late = true
}
/** Ends a save, kept or not. The last of several that were on their way together has the open page read the bracket. */
export function endSave(arrived: BracketData): void {
  const saves = unanswered.get(arrived)
  if (saves?.count && --saves.count === 0 && saves.together) readers.get(arrived)?.()
}
/**
 * Keeps what a read brought, unless something was kept while it was on its way. A read is not a
 * save: it takes no number, so a slower save still counts when it answers.
 */
export function keepRead(arrived: BracketData, shownWhenAsked: BracketData, read: BracketData): boolean {
  if (latestOf(arrived) !== shownWhenAsked) return false
  keep(arrived, read, savedSince.get(arrived)?.number ?? 0)
  return true
}
export function latestOf(arrived: BracketData): BracketData { return savedSince.get(arrived)?.data ?? arrived }

/** Hears of saves for this data, also one that answers after the page was left and brought back. */
export function watchSaved(arrived: BracketData, on: (saved: BracketData) => void): () => void {
  const all = watching.get(arrived) ?? new Set()
  watching.set(arrived, all.add(on))
  return () => { all.delete(on) }
}

// A whole page load from history can be an old copy kept by the browser.
const shown = new WeakSet<BracketData>()
export function mayBeStale(arrived: BracketData, navigation: string | undefined): boolean {
  const again = shown.has(arrived)
  shown.add(arrived)
  return again || navigation === 'back_forward'
}

/** Asks the site for the bracket as it is now. Says nothing unless it differs from what is shown (null: always says). */
export async function fetchLatest(url: string, shownNow: BracketData | null, on: (data: BracketData) => void, fetchFn: typeof fetch) {
  try {
    const res = await fetchFn(url, { cache: 'no-store' })
    if (!res.ok) return
    const data = (await res.json() as { bracket?: { data?: BracketData } }).bracket?.data
    if (data && JSON.stringify(data) !== JSON.stringify(shownNow)) on(data)
  } catch {
    // The copy on screen stays.
  }
}

/**
 * Reads the bracket once after each burst of saves, for as long as the page is open. Tells the page what
 * was shown and what is now, if that changed. It was asked after every save had ended, so it also replaces
 * what the read on return brought. Not used: a read that comes back after the page was left, after a newer
 * one of these, or after another save was kept.
 */
export function readAfterBurst(arrived: BracketData, url: string, on: (was: BracketData, is: BracketData) => void, fetchFn: typeof fetch): () => void {
  let left = false, asked = 0, brought = 0
  const lastSave = () => savedSince.get(arrived)?.number ?? 0
  const read = () => {
    const number = ++asked, save = lastSave()
    void fetchLatest(url, null, is => {
      if (left || number < brought || lastSave() !== save) return
      brought = number
      const was = latestOf(arrived)
      if (JSON.stringify(is) !== JSON.stringify(was) && keepRead(arrived, was, is)) on(was, is)
    }, fetchFn)
  }
  readers.set(arrived, read)
  return () => {
    left = true
    if (readers.get(arrived) === read) readers.delete(arrived)
  }
}
