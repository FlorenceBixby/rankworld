// Small rules for the bracket page, kept apart from React so they can be tested.
import type { BracketData } from '@/lib/types'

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

// Back and Forward bring a page back with the data it first arrived with. What was saved after
// that is kept here, by that data, so a newly fetched copy is never replaced.
const savedSince = new WeakMap<BracketData, BracketData>()
export function keepSaved(arrived: BracketData, saved: BracketData): void { savedSince.set(arrived, saved) }
export function latestOf(arrived: BracketData): BracketData { return savedSince.get(arrived) ?? arrived }
