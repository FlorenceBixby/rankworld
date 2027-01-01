// Keeps a repeated tap or key from landing on what the page itself has just moved there: the next match it scrolled
// to, or an entry behind a question that closed. Kept apart from React, with the times passed in, for tests.

/** A press on the same spot this soon after the one before is a repeat of it, once the page has moved. Double taps come up to 450 ms apart. */
export const REPEAT_MS = 475
/** Nobody has read a new match sooner than this after the page stopped. */
export const LOOK_MS = 250
/** The same for the result, which comes in where a match is expected, with links that leave the page. Only for taps: a key goes to Share result, which doesn't. */
export const RESULT_LOOK_MS = 1000
/** The page counts as moving until it has stood still this long. */
export const STILL_MS = 120
/** Two taps this close together are on the same spot: about the height of an entry. */
export const SPOT_PX = 48
/** A scroll is followed until nothing has moved for the first of these, and never longer than the second. */
const REST_MS = 700, FOLLOW_MS = 2000
/** A scroll has ended once nothing has moved for this long. */
const ENDED_MS = 200

export function tapGuard() {
  /** When the page was last seen moving. */
  let still = -Infinity
  /** How long a visitor needs to see what came then, before a tap on it can be meant. */
  let toSee = LOOK_MS
  // The last tap and the last key, counted or not: pressing on and on stays one long repeat.
  let tap = { x: Infinity, y: Infinity, at: -Infinity, held: false }
  let key = { at: -Infinity, held: false }
  let focus: unknown = null
  let look = (_now: number) => {}
  let soon = { near: false, spot: false, moving: false }

  /** Whether a press where the one before was comes too soon. Without a move in between, quick ones are fine. */
  const tooSoon = (before: { at: number; held: boolean }, at: number, look: number) =>
    (still >= before.at || before.held) && (at - before.at < REPEAT_MS || at < still + look)

  return {
    /** The page has just moved itself. `focused` is what it gave focus to, if it did, and `needs` how long a visitor needs to see what came. */
    moved(now: number, focused: unknown = null, needs = LOOK_MS) {
      focus = focused
      toSee = needs
      // With the result there is no next match to follow, and what pushes the last one down later is no news.
      if (needs === RESULT_LOOK_MS) look = () => {}
      still = now
    },
    /** Follows a scroll by where something is, as not every browser says when one has ended, and then calls `ended`. */
    follow(where: () => string, clock: () => number, frame: (next: () => void) => unknown, ended?: () => void) {
      const start = clock()
      let tell = ended
      let was = where()
      const mine = look = now => {
        const is = where()
        if (is !== was) { was = is; still = now }
      }
      const step = () => {
        if (look !== mine) return
        const now = clock()
        look(now)
        const rest = now - Math.max(still, start)
        if (tell && rest >= ENDED_MS) { tell(); tell = undefined }
        if (look !== mine) return // it scrolled on
        if (rest < REST_MS && now < start + FOLLOW_MS) frame(step)
        else look = () => {}
      }
      frame(step)
    },
    /** A finger or mouse goes down. `at` is when it did, `now` when the page hears of it. */
    press(x: number, y: number, at: number, now: number) {
      look(now)
      const near = Math.hypot(x - tap.x, y - tap.y) <= SPOT_PX
      soon = { near, spot: near && tooSoon(tap, at, toSee), moving: at < still + STILL_MS }
      tap = { x, y, at, held: soon.spot }
    },
    /** Whether the tap that went down last doesn't count: too soon, or the page moved under it before it was let go. While the page moves, no entry can be aimed at. */
    stopsTap: (onEntry: boolean) => soon.spot || (soon.moving && onEntry) || (still >= tap.at && (soon.near || onEntry)),
    /** Whether a key came too soon for what the page has just given focus to. After Tab or an arrow away it counts at once. `held`: the key is held down. */
    stopsKey(on: unknown, at: number, held = false) {
      // A key after a tap repeats nothing.
      const stop = !!focus && on === focus && (held || (key.at > tap.at && tooSoon(key, at, LOOK_MS)))
      key = { at, held: stop }
      return stop
    },
  }
}
export type TapGuard = ReturnType<typeof tapGuard>
