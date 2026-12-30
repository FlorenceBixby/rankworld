// The bracket stays where it is while things come and go around it, and the visitor is taken to the next match.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const slots = (page: Page) => page.getByTestId('vote-slot')
const WIDTHS: [number, number][] = [[375, 812], [390, 664], [768, 1024], [1280, 800]]

let visitors = 0
async function made(request: APIRequestContext, size: number) {
  // Each bracket comes from another address, so the limit on new brackets a minute doesn't stop the run.
  const res = await request.post('/api/brackets', {
    headers: { 'CF-Connecting-IP': `10.1.${test.info().parallelIndex + (Date.now() >> 10) % 200}.${++visitors % 250}` },
    data: { title: `Steady ${size}`, category: 'Other', size, items: Array.from({ length: size }, (_, i) => `Item ${i + 1}`) },
  })
  expect(res.status()).toBe(201)
  return `/b/${(await res.json() as { shareToken: string }).shareToken}`
}
async function open(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
}
/** Where the first entry is on the page. */
const firstAt = (page: Page) => page.locator('.match-slot').first().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x + scrollX), Math.round(r.y + scrollY)] })
const saved = (page: Page) => page.waitForResponse(r => r.request().method() === 'PUT')
/** Waits until the page shows that this many picks are saved. An answer can take a while to arrive whole after it starts. */
const counted = (page: Page, picks: number, size: number) => expect(page.getByText(`${Math.round(picks / (size - 1) * 100)}%`, { exact: true })).toBeVisible()
async function press(page: Page, x: number, y: number, touch: boolean) { await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)) }
const centre = async (page: Page, name: string) => {
  const b = (await page.getByRole('button', { name: `Pick ${name}`, exact: true }).boundingBox())!
  const at: [number, number] = [b.x + b.width / 2, b.y + b.height / 2]
  return at
}
/** Open entries a visitor can see and press now. */
const onScreen = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="vote-slot"]')].filter(e => {
  const r = e.getBoundingClientRect()
  return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-testid="vote-slot"]') === e
}).map(e => e.getAttribute('aria-label')!.replace('Pick ', '')))
/** Waits until nothing scrolls any more. */
const still = (page: Page) => page.evaluate(async () => {
  const at = () => [scrollY, document.querySelector('[role="region"]')!.scrollLeft].join()
  for (let last = '', same = 0; same < 6;) { await new Promise(r => setTimeout(r, 50)); same = at() === last ? same + 1 : 0; last = at() }
})

test('the first entry never moves: human check, picks, a failed pick, and a second tap lands where it was aimed', async ({ page, request, isMobile }) => {
  for (const [width, height] of WIDTHS) {
    if (isMobile !== width < 1000) continue
    await page.setViewportSize({ width, height })
    await open(page, await made(request, 16))
    const start = await firstAt(page), where = `${width} px`
    // The built test copy has no real check, so a box of the real one's size stands in for it.
    await page.getByTestId('human-check').evaluate(e => { const box = document.createElement('div'); box.id = 'box'; box.style.cssText = 'width:300px;height:65px;background:#ccc'; e.appendChild(box) })
    expect(await page.locator('#box').isVisible(), where).toBe(true)
    expect(await firstAt(page), where).toEqual(start)
    const second = await centre(page, 'Item 5')
    let answer = saved(page)
    await press(page, ...await centre(page, 'Item 1'), isMobile)
    await answer
    answer = saved(page)
    await press(page, ...second, isMobile)
    expect((await answer).request().postDataJSON().winner.name, where).toBe('Item 5')
    await expect(slots(page).filter({ hasText: 'Item 6' }), where).toHaveCount(0)
    expect(await firstAt(page), where).toEqual(start)

    await page.route('**/api/brackets/*', r => r.request().method() === 'PUT' ? r.fulfill({ status: 500, body: '{}' }) : r.fallback())
    await press(page, ...await centre(page, 'Item 3'), isMobile)
    await expect(page.getByTestId('vote-retry'), where).toBeInViewport({ ratio: 1 })
    expect(await firstAt(page), where).toEqual(start)
    await page.unroute('**/api/brackets/*')
    await page.getByTestId('vote-retry').click()
    await expect(page.getByTestId('vote-retry')).toHaveCount(0)
    expect(await firstAt(page), where).toEqual(start)
  }
})

test('when the human check goes away after the first pick, a quick second tap picks what was under the finger', async ({ page, request, isMobile }) => {
  await open(page, await made(request, 16))
  // The built test copy shows no check, so a box of the real one's size stands where it would be, for as long as the page keeps it.
  await page.addStyleTag({ content: 'div:has(> [data-testid="turnstile-bypass"])::after { content: ""; display: block; width: 300px; height: 65px; background: #ccc }' })
  const check = page.locator('div:has(> [data-testid="turnstile-bypass"])')
  expect((await check.boundingBox())!.height).toBeGreaterThanOrEqual(65)
  // Where the finger is going before the first pick; it lands there as soon as the check is gone.
  const aimed = await centre(page, 'Item 5')
  let answer = saved(page)
  await press(page, ...await centre(page, 'Item 1'), isMobile)
  expect((await answer).status()).toBe(200)
  await expect(check).toHaveCount(0)
  answer = saved(page)
  await press(page, ...aimed, isMobile)
  expect((await answer).request().postDataJSON().winner.name).toBe('Item 5')
})

test('nothing scrolls up and down inside a bracket, at any size', async ({ page, request, isMobile }) => {
  for (const size of [8, 16, 32, 64]) {
    const path = await made(request, size)
    for (const [width, height] of WIDTHS) {
      if (isMobile !== width < 1000) continue
      await page.setViewportSize({ width, height })
      await open(page, path)
      const m = await page.getByRole('region', { name: 'Bracket' }).evaluate(e => ({ inside: e.scrollHeight - e.clientHeight, page: document.documentElement.scrollWidth - innerWidth }))
      expect(m, `${size} entries, ${width} px`).toEqual({ inside: 0, page: 0 })
    }
  }
})

for (const motion of ['reduce', 'no-preference'] as const) {
  test(`after every pick there is something to pick on screen (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.setTimeout(240_000)
    await page.emulateMedia({ reducedMotion: motion })
    for (const [width, height] of WIDTHS) for (const size of motion === 'reduce' ? [8, 16, 32] : [16]) {
      if (isMobile !== width < 1000) continue
      await page.setViewportSize({ width, height })
      await page.context().clearCookies() // a new visitor each time: one may make 120 picks a minute
      await open(page, await made(request, size))
      for (let n = 1; n < size; n++) {
        const seen = await onScreen(page)
        expect(seen.length, `${size} entries, ${width} px, before pick ${n}`).toBeGreaterThan(0)
        const answer = saved(page)
        await press(page, ...await centre(page, seen[0]), isMobile)
        expect((await answer).status(), `pick ${n}`).toBe(200)
        await counted(page, n, size)
        await still(page)
      }
      await expect(page.getByTestId('champion-panel')).toBeInViewport()
    }
  })
}

test('the page stays put for a visitor who scrolls or holds a finger down while the pick is saved', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'fingers')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, await made(request, 8))
  for (const n of [1, 3]) { const a = saved(page); await press(page, ...await centre(page, `Item ${n}`), true); await a }
  await still(page)
  await page.route('**/api/brackets/*', async r => { if (r.request().method() === 'PUT') await new Promise(d => setTimeout(d, 600)); await r.fallback() })
  const left = () => page.getByRole('region', { name: 'Bracket' }).evaluate(e => Math.round(e.scrollLeft))
  const answer = saved(page)
  await press(page, ...await centre(page, 'Item 1'), true)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 30, y: 600 }] })
  const before = await left()
  await answer
  await page.waitForTimeout(400)
  expect(await left()).toBe(before)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(400)
  expect(await left()).toBe(before)
})

test('a keyboard pick still moves focus to the next match, and it is on screen', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, await made(request, 8))
  await slots(page).first().focus()
  for (let n = 1; n < 7; n++) {
    const answer = saved(page)
    await page.keyboard.press('Enter')
    await answer
    await counted(page, n, 8)
    await expect(page.locator('[data-testid="vote-slot"]:focus')).toHaveCount(1)
    await still(page)
    const focused = await page.evaluate(() => document.activeElement!.getAttribute('aria-label')!.replace('Pick ', ''))
    expect(await onScreen(page), `after pick ${n}`).toContain(focused)
  }
})

test('a second tap during a slow save is saved too', async ({ page, request, isMobile }) => {
  await open(page, await made(request, 8))
  const sent: string[] = []
  await page.route('**/api/brackets/*', async r => {
    if (r.request().method() === 'PUT') { sent.push(r.request().postDataJSON().winner.name); await new Promise(d => setTimeout(d, 1200)) }
    await r.fallback()
  })
  await press(page, ...await centre(page, 'Item 1'), isMobile)
  await press(page, ...await centre(page, 'Item 3'), isMobile)
  await expect(page.getByRole('button', { name: /, saving$/ })).toHaveCount(2)
  await page.getByRole('button', { name: 'Pick Item 2', exact: true }).click()
  await expect(page.getByTestId('busy-msg')).toBeVisible()
  await expect(page.getByTestId('busy-msg')).toContainText('wasn’t counted')
  await expect(page.getByRole('button', { name: 'Pick Item 4', exact: true })).toHaveCount(0)
  expect(sent).toEqual(['Item 1', 'Item 3'])
  await expect(page.getByTestId('busy-msg')).toHaveText('')
})

test('the line for a first-time visitor goes with the first pick and moves nothing', async ({ page, request, isMobile }) => {
  await open(page, await made(request, 8))
  const line = page.getByText('Tap the one you like better.'), start = await firstAt(page)
  await expect(line).toBeInViewport({ ratio: 1 })
  await press(page, ...await centre(page, 'Item 1'), isMobile)
  await expect(line).toHaveCount(0)
  expect(await firstAt(page)).toEqual(start)
})

test('Report asks first: Cancel and Escape send nothing, Report sends once, by keyboard too', async ({ page, request }) => {
  await open(page, await made(request, 8))
  let sent = 0
  await page.route('**/report', r => { sent++; return r.fulfill({ status: 200, body: '{}' }) })
  const start = await firstAt(page), ask = page.getByRole('dialog', { name: 'Report this bracket?' }), report = page.getByTestId('report-btn')
  await report.click()
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toBeHidden()
  await report.focus()
  await page.keyboard.press('Enter')
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(ask).toBeHidden()
  await expect(report).toBeFocused()
  expect(sent).toBe(0)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+Tab')
  await expect(ask.getByRole('button', { name: 'Report', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(ask).toBeHidden()
  await expect(page.getByTestId('report-msg')).toHaveText('Reported')
  await report.click()
  await expect(ask).toBeHidden()
  expect(sent).toBe(1)
  expect(await firstAt(page)).toEqual(start)
})
