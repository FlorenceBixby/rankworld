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
