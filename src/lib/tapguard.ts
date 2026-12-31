// Keeps a repeated tap from landing on what the page itself has just moved under the finger: the next match it
// scrolled to, or an entry behind a question that closed. Kept apart from React, with the times passed in, for tests.

/** A tap on the same spot counts again this long after the page stopped. Second taps come up to 0.7 s after the first. */
export const HOLD_MS = 700
/** The page counts as moving until it has stood still this long. */
export const STILL_MS = 120
/** Two taps this close together are on the same spot: about the height of an entry. */
export const SPOT_PX = 48
/** A held-back tap holds back the next one for at least this long, so tapping on and on never gets through. */
export const AGAIN_MS = 400
/** No scroll is followed longer than this. */
const FOLLOW_MS = 2000

type Spot = { x: number; y: number }

export function tapGuard() {
  let still = -Infinity, until = -Infinity
  let last: Spot | null = null, spot: Spot | null = null
  let focus: unknown = null
  let look = (_now: number) => {}
  let soon = { spot: false, moving: false }

  const stopped = (now: number) => { still = now; until = Math.max(until, now + HOLD_MS) }
  const heldBack = (at: number) => { until = Math.max(until, at + AGAIN_MS) }

  return {
    /** The page has just moved itself. `focused` is what it gave focus to, if it did. */
    moved(now: number, focused: unknown = null) {
      spot = last
      focus = focused
      until = -Infinity
      stopped(now)
    },
    /** Follows a scroll by where something is, as not every browser says when one has ended. */
    follow(where: () => string, clock: () => number, frame: (next: () => void) => unknown) {
      const start = clock()
      let was = where()
      const mine = look = now => {
        const is = where()
        if (is !== was) { was = is; stopped(now) }
      }
      const step = () => {
        if (look !== mine) return
        const now = clock()
        look(now)
        if (now < until && now < start + FOLLOW_MS) frame(step)
        else look = () => {}
      }
      frame(step)
    },
    /** A finger or mouse goes down. `at` is when it did, `now` when the page hears of it. */
    press(x: number, y: number, at: number, now: number) {
      look(now)
      const near = !!spot && Math.hypot(x - spot.x, y - spot.y) <= SPOT_PX
      soon = { spot: near && at < until, moving: at < still + STILL_MS }
      if (soon.spot) heldBack(at)
      else last = { x, y }
    },
    /** Whether the tap that went down last came too soon. While the page moves, no entry can be aimed at. */
    stopsTap: (onEntry: boolean) => soon.spot || (soon.moving && onEntry),
    /** Whether a key came too soon for what the page has just given focus to. Tab or an arrow away and it counts at once. */
    stopsKey(on: unknown, at: number) {
      if (!focus || on !== focus || at >= until) return false
      heldBack(at)
      return true
    },
  }
}
export type TapGuard = ReturnType<typeof tapGuard>
