// Work that several requests wait for: a font, or one bracket's drawing. It belongs to the request that
// started it, and would end unfinished with that request. So it is handed to waitUntil at once, nobody
// waits longer than the limit, and work that failed or got stuck is forgotten and started again.

/** How long a font may take, and a whole picture. Fonts give up first, so their picture can say why. */
export const FONT_LIMIT = 5_000
export const DRAW_LIMIT = 8_000

export interface Wait { waitUntil(work: Promise<unknown>): void; now(): number }

/** Keys kept for `ms`, at most `most` of them: the oldest goes first. */
export function remembered(most: number, ms: number) {
  const until = new Map<string, number>()
  return {
    has: (key: string, now: number) => (until.get(key) ?? 0) > now,
    add(key: string, now: number) {
      // Taken out first, so a key that comes again counts as new and not as the oldest.
      until.delete(key)
      until.set(key, now + ms)
      if (until.size > most) until.delete(until.keys().next().value!)
    },
  }
}

export function sharedWork<T>(limit: number) {
  const started = new Map<string, { work: Promise<T>; at: number }>()
  const current = (key: string, now: number) => {
    const w = started.get(key)
    // The requests that would have given up on it can be gone, and their timers with them.
    if (w && now - w.at >= limit) { started.delete(key); return undefined }
    return w
  }
  return {
    running: (key: string, wait: Pick<Wait, 'now'>) => !!current(key, wait.now()),
    async get(key: string, start: () => Promise<T>, wait: Wait): Promise<T> {
      const now = wait.now()
      let mine = current(key, now)
      const forget = (w: typeof mine) => { if (started.get(key) === w) started.delete(key) }
      if (!mine) {
        const w = { work: start(), at: now }
        started.set(key, w)
        wait.waitUntil(w.work.then(() => forget(w), () => forget(w)))
        mine = w
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([mine.work, new Promise<never>((_, fail) => {
          timer = setTimeout(() => { forget(mine); fail(new Error(`${key} took too long`)) }, limit - (now - mine.at))
        })])
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
