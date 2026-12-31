// Whatever is tapped or pressed twice counts once: the second one never lands on what the page moved there.
import { expect, test, type Page } from '@playwright/test'
import { centre, counted, made, onScreen, open, press, slots, still } from './bracket'

test.beforeEach(async ({ context, baseURL }) => {
  await context.route(url => url.origin !== baseURL && url.protocol.startsWith('http'), route => route.abort())
  // Not every browser says when scrolling has ended, so nothing may depend on it.
  await context.addInitScript(() => addEventListener('scrollend', e => e.stopImmediatePropagation(), true))
})
/** Answers each pick after `ms`, and notes which entries were sent. */
async function slowly(page: Page, ms: { answer: number }) {
  const sent: string[] = []
  await page.route('**/api/brackets/*', async r => {
    if (r.request().method() === 'PUT') { sent.push(r.request().postDataJSON().winner.name); await new Promise(d => setTimeout(d, ms.answer)) }
    await r.fallback()
  })
  return sent
}
/** Does something twice, the second time `gap` ms after the first began. */
async function twice(page: Page, gap: number, act: () => Promise<unknown>) {
  const start = Date.now()
  await act()
  await page.waitForTimeout(Math.max(0, gap - (Date.now() - start)))
  await act()
}
/** Longer than any tap is held back. */
const rested = async (page: Page) => { await still(page); await page.waitForTimeout(900) }

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`every tap of a bracket repeated on the same spot: no pick but the visitor’s (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(!isMobile && motion === 'reduce', 'the phones cover it')
    test.setTimeout(400_000)
    await page.emulateMedia({ reducedMotion: motion })
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
    const ms = { answer: 0 }, sent = await slowly(page, ms)
    for (const answer of [100, 400]) for (const gap of [300, 500, 700]) {
      ms.answer = answer
      sent.length = 0
      const meant: string[] = []
      await page.context().clearCookies()
      await open(page, await made(request, 8))
      for (let n = 1; n < 8; n++) {
        const [entry] = await onScreen(page), where = `answer ${answer} ms, taps ${gap} ms apart, pick ${n}`
        expect(entry, where).toBeTruthy()
        const b = (await page.getByRole('button', { name: `Pick ${entry}`, exact: true }).boundingBox())!
        // In the middle, and near the left edge: that is where the next match often stops under the finger.
        const at = [answer === 100 ? Math.max(b.x, 0) + 14 : b.x + b.width / 2, b.y + b.height / 2] as const
        meant.push(entry)
        await twice(page, gap, () => press(page, ...at, isMobile))
        await counted(page, n, 8)
        await rested(page)
        expect(sent, where).toEqual(meant)
      }
    }
  })
}

test('after the page has moved: another spot counts as soon as it stops, the same spot says it didn’t and counts a moment later', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'fingers')
  await page.setViewportSize({ width: 375, height: 667 })
  const sent = await slowly(page, { answer: 100 })
  /** Plays until the page has just brought the next match over, right under the finger. */
  const underTheFinger = async () => {
    sent.length = 0
    await open(page, await made(request, 8))
    for (const [n, name] of ['Item 1', 'Item 3', 'Item 1'].entries()) {
      if (n) await rested(page)
      const b = (await page.getByRole('button', { name: `Pick ${name}`, exact: true }).boundingBox())!
      // Near its left edge, the next match stops right under the finger.
      const at = [b.x + 14, b.y + b.height / 2] as const
      await press(page, ...at, true)
      await counted(page, n + 1, 8)
      if (n < 2) continue
      // Until it has stood still for a while: a scroll can pause on its way.
      await page.evaluate(async () => {
        const region = document.querySelector('[role="region"]')!, start = region.scrollLeft
        for (let i = 0; i < 60 && region.scrollLeft === start; i++) await new Promise(r => setTimeout(r, 10))
        for (let last = -1, since = performance.now(); performance.now() - since < 300;) { if (last !== region.scrollLeft) { last = region.scrollLeft; since = performance.now() } await new Promise(r => requestAnimationFrame(r)) }
      })
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="vote-slot"]')?.getAttribute('aria-label'), at)).toMatch(/^Pick /)
      return at
    }
    throw new Error('not reached')
  }
  const at = await underTheFinger()
  await press(page, ...at, true)
  await expect(page.getByTestId('busy-msg')).toContainText('wasn’t counted')
  expect(sent).toHaveLength(3)
  await page.waitForTimeout(1000)
  await press(page, ...at, true)
  await expect.poll(() => sent).toHaveLength(4)

  const again = await underTheFinger()
  const spots = await Promise.all((await onScreen(page)).map(async name => ({ name, at: await centre(page, name) })))
  const away = spots.find(s => Math.hypot(s.at[0] - again[0], s.at[1] - again[1]) > 60)!
  await press(page, ...away.at, true)
  await expect.poll(() => sent).toEqual(['Item 1', 'Item 3', 'Item 1', away.name])
  await expect(page.getByTestId('busy-msg')).toHaveText('')
})

test('Enter pressed twice, or held down, picks once', async ({ page, request, browserName }) => {
  test.setTimeout(200_000)
  const ms = { answer: 0 }, sent = await slowly(page, ms)
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.replace('Pick ', '') ?? '')
  for (const answer of [100, 400]) for (const gap of [300, 500, 700, 0]) {
    ms.answer = answer
    sent.length = 0
    const meant: string[] = []
    await page.context().clearCookies()
    await open(page, await made(request, 8))
    await slots(page).first().focus()
    for (let n = 1; n < 8; n++) {
      meant.push(await focused())
      if (gap) await twice(page, gap, () => page.keyboard.press('Enter'))
      else { // held: the browser repeats the key
        for (let i = 0; i < 20; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(40) }
        await page.keyboard.up('Enter')
      }
      await counted(page, n, 8)
      await rested(page)
      expect(sent, `${browserName}, answer ${answer} ms, ${gap ? `${gap} ms apart` : 'held'}, pick ${n}`).toEqual(meant)
    }
  }
})

test('Report, Cancel and Try again tapped twice pick nothing behind them, by key neither', async ({ page, request, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
  const sent = await slowly(page, { answer: 0 })
  let reports = 0
  await page.route('**/report', r => { reports++; return r.fulfill({ status: 500, body: '{}' }) })
  const ask = page.getByRole('dialog', { name: 'Report this bracket?' })
  const middle = async (name: string) => { const b = (await ask.getByRole('button', { name, exact: true }).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
  for (const name of ['Report', 'Cancel']) for (const gap of [80, 180, 400]) {
    await open(page, await made(request, 16))
    await page.getByTestId('report-btn').click()
    const at = await middle(name), before = reports
    await twice(page, gap, () => press(page, ...at, isMobile))
    await page.waitForTimeout(600)
    expect([sent.length, reports - before], `${name}, ${gap} ms`).toEqual([0, name === 'Report' ? 1 : 0])
    await expect(ask).toBeHidden()
  }
  for (const name of ['Report', 'Cancel']) {
    await open(page, await made(request, 16))
    await page.getByTestId('report-btn').click()
    await ask.getByRole('button', { name, exact: true }).focus()
    const before = reports
    await twice(page, 180, () => page.keyboard.press('Enter'))
    await page.waitForTimeout(300)
    await expect(ask, name).toBeHidden()
    expect(reports - before).toBe(name === 'Report' ? 1 : 0)
  }

  // Try again lies over the entries too.
  await open(page, await made(request, 32))
  let fail = true
  await page.route('**/api/brackets/*', r => r.request().method() === 'PUT' && fail ? r.fulfill({ status: 500, body: '{}' }) : r.fallback())
  await press(page, ...await centre(page, 'Item 1'), isMobile)
  const b = (await page.getByTestId('vote-retry').boundingBox())!
  fail = false
  await twice(page, 250, () => press(page, b.x + b.width / 2, b.y + b.height / 2, isMobile))
  await counted(page, 1, 32)
  await page.waitForTimeout(500)
  expect(sent).toEqual(['Item 1'])
})

test('the Report question is a small box in the middle', async ({ page, request }) => {
  await open(page, await made(request, 8))
  await page.getByTestId('report-btn').click()
  const box = (await page.getByRole('dialog', { name: 'Report this bracket?' }).boundingBox())!, width = page.viewportSize()!.width
  expect(box.width).toBeLessThanOrEqual(Math.min(360, width - 32))
  expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(10)
})
