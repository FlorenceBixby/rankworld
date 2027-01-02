// What the flows about a steady page share.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

export const slots = (page: Page) => page.getByTestId('vote-slot')

let visitors = 0
export async function made(request: APIRequestContext, size: number) {
  // Each bracket comes from another address, so the limit on new brackets a minute doesn't stop the run.
  const res = await request.post('/api/brackets', {
    headers: { 'CF-Connecting-IP': `10.1.${test.info().parallelIndex + (Date.now() >> 10) % 200}.${++visitors % 250}` },
    data: { title: `Steady ${size}`, category: 'Other', size, items: Array.from({ length: size }, (_, i) => `Item ${i + 1}`) },
  })
  expect(res.status()).toBe(201)
  return `/b/${(await res.json() as { shareToken: string }).shareToken}`
}
export async function open(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  await watchPace(page)
}
/** Where the first entry is on the page. */
export const firstAt = (page: Page) => page.locator('.match-slot').first().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x + scrollX), Math.round(r.y + scrollY)] })
export const saved = (page: Page) => page.waitForResponse(r => r.request().method() === 'PUT')
/** Waits until the page shows that this many picks are saved. An answer can take a while to arrive whole after it starts. */
export const counted = (page: Page, picks: number, size: number) => expect(page.getByText(`${Math.round(picks / (size - 1) * 100)}%`, { exact: true })).toBeVisible()
export async function press(page: Page, x: number, y: number, touch: boolean) { await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)) }
export const centre = async (page: Page, name: string) => {
  const b = (await page.getByRole('button', { name: `Pick ${name}`, exact: true }).boundingBox())!
  const at: [number, number] = [b.x + b.width / 2, b.y + b.height / 2]
  return at
}
/** Open entries a visitor can see and press now. */
export const onScreen = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]')].filter(e => {
  const r = e.getBoundingClientRect()
  return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-testid="vote-slot"]') === e
}).map(e => e.getAttribute('aria-label')!.replace('Pick ', '')))
/** Waits until nothing scrolls any more. */
export const still = (page: Page) => page.evaluate(async () => {
  const at = () => [scrollY, document.querySelector('[role="region"]')!.scrollLeft].join()
  for (let last = '', same = 0; same < 6;) { await new Promise(r => setTimeout(r, 50)); same = at() === last ? same + 1 : 0; last = at() }
})

type Pace = { settled: number; pressed: number; presses: { since: number; gap: number; on: string | null; match: string | null }[] }
type WithPace = Window & { pace?: Pace }
/** Notes in the page when it last changed or moved, and for each press how long that was after it and after the press before. */
const watchPace = (page: Page) => page.evaluate(() => {
  const w = window as WithPace
  if (w.pace) return
  const pace: Pace = w.pace = { settled: performance.now(), pressed: -Infinity, presses: [] }
  const name = (e?: Element | null) => e?.closest('[data-testid="vote-slot"]')?.getAttribute('aria-label')?.replace('Pick ', '') ?? null
  let last = ''
  const note = () => {
    const entries = [...document.querySelectorAll('[data-testid="vote-slot"]')].map(name)
    const is = [Math.round(scrollY), Math.round(document.querySelector('[role="region"]')?.scrollLeft ?? 0), name(document.activeElement), ...entries].join()
    if (is !== last) { last = is; pace.settled = performance.now() }
  }
  const pressed = (e: Event, at?: Element | null) => {
    note() // What changed since the last frame was there before this press, but not for anyone to see yet.
    // The match too: an entry that has just won can be in the next one under the same name.
    const match = at?.closest('[data-testid="vote-slot"]')?.closest('[role="group"][aria-label]')?.getAttribute('aria-label') ?? null
    pace.presses.push({ since: e.timeStamp - pace.settled, gap: e.timeStamp - pace.pressed, on: name(at), match })
    pace.pressed = e.timeStamp
  }
  addEventListener('pointerdown', e => pressed(e, document.elementFromPoint(e.clientX, e.clientY)), true)
  addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') pressed(e, document.activeElement) }, true)
  const frame = () => { note(); requestAnimationFrame(frame) }
  frame()
})
/** Every press since the last time this was asked. */
export async function presses(page: Page) {
  await watchPace(page)
  return page.evaluate(() => (window as WithPace).pace!.presses.splice(0))
}
/**
 * Waits as a quick person does before the next press: 300 ms after the page has come to rest, to see what is there now.
 * And 480 ms after the last press at least: sooner, the page takes it for a double tap (REPEAT_MS in src/lib/tapguard.ts).
 * That only adds to the wait when nothing scrolled and the answer took under 180 ms.
 */
export async function look(page: Page) {
  await watchPace(page)
  await page.evaluate(async () => {
    const pace = (window as WithPace).pace!
    // The page is noted once a frame, so a frame has to pass first: a change since the last one isn't in `settled` yet.
    do await new Promise(r => requestAnimationFrame(() => setTimeout(r, 5)))
    while (performance.now() < Math.max(pace.settled + 300, pace.pressed + 480))
  })
}
