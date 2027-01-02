// Whatever is tapped or pressed twice counts once: the second one never lands on what the page moved there.
import { expect, test, type Page } from '@playwright/test'
import { centre, counted, look, made, onScreen, open, press, presses, slots } from './bracket'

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
/** Does something several times, each `gap` ms after the one before began. */
async function repeat(page: Page, times: number, gap: number, act: () => Promise<unknown>) {
  const start = Date.now()
  for (let n = 0; n < times; n++) {
    await page.waitForTimeout(Math.max(0, start + n * gap - Date.now()))
    await act()
  }
}
const twice = (page: Page, gap: number, act: () => Promise<unknown>) => repeat(page, 2, gap, act)
/** How often and how fast: a double, triple and fivefold press. The unit tests go up to 450 ms; here the computer may be a little late. */
const REPEATS = [[3, 120], [5, 200], [2, 300], [2, 430], [5, 430]] as const
/**
 * The presses just made, and whether they were as quick as meant. If this computer held one up until it was no longer a repeat, the page
 * is right to count it, so that round shows nothing about double taps. It is said in the output, and more than two of them fail the flow.
 */
async function quick(page: Page, slow: string[], where: string) {
  const gaps = (await presses(page)).map(p => Math.round(p.gap)).slice(1), ok = gaps.every(g => g < 475)
  if (!ok) { slow.push(`${where}: ${gaps}`); console.log(`This computer was late, not judged: ${slow.at(-1)}`) }
  expect(slow.length, `too slow to tell: ${slow.join('; ')}`).toBeLessThanOrEqual(2)
  return { ok, gaps }
}
/** In the middle, or near the left edge: that is where the next match often stops under the finger. */
async function spotOn(page: Page, entry: string, edge: boolean) {
  const b = (await page.getByRole('button', { name: `Pick ${entry}`, exact: true }).boundingBox())!
  return [edge ? Math.max(b.x, 0) + 14 : b.x + b.width / 2, b.y + b.height / 2] as const
}
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.replace('Pick ', '') ?? '')

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`every tap of a bracket repeated on the same spot: no pick but the visitor’s (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(!isMobile && motion === 'reduce', 'the phones cover it')
    test.setTimeout(500_000)
    await page.emulateMedia({ reducedMotion: motion })
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
    const ms = { answer: 0 }, sent = await slowly(page, ms), slow: string[] = []
    for (const answer of [60, 400]) for (const [times, gap] of REPEATS) {
      ms.answer = answer
      sent.length = 0
      let meant: string[] = [], last = { ok: true, gaps: [] as number[] }
      await page.context().clearCookies()
      await open(page, await made(request, 8))
      while (meant.length < 7) {
        const [entry] = await onScreen(page), where = `answer ${answer} ms, ${times} taps ${gap} ms apart, pick ${meant.length + 1}`
        expect(entry, where).toBeTruthy()
        const at = await spotOn(page, entry, answer === 60)
        meant.push(entry)
        await presses(page)
        await repeat(page, times, gap, () => press(page, ...at, isMobile))
        await look(page)
        last = await quick(page, slow, where)
        if (last.ok) expect(sent, `${where}, really ${last.gaps}`).toEqual(meant)
        else meant = [...sent]
        await counted(page, meant.length, 8)
        await look(page)
      }
      // The last tap is repeated too, and takes focus from nothing.
      if (last.ok) await expect(page.getByRole('button', { name: 'Share result' }), `answer ${answer} ms, taps ${last.gaps} ms apart`).toBeFocused()
    }
  })
}

// Half a second or more after the first, a second press may be meant: it counts if there was time to see the new match.
for (const by of ['tap', 'key'] as const) {
  test(`a second ${by} 0.5 or 0.7 s after the first counts only if the new match could be seen`, async ({ page, request, isMobile }) => {
    test.setTimeout(200_000)
    await page.emulateMedia({ reducedMotion: by === 'key' ? 'reduce' : 'no-preference' })
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
    const ms = { answer: 0 }, sent = await slowly(page, ms), onNew = { seen: 0, unseen: 0 }
    for (const answer of [100, 400]) for (const gap of [500, 700]) {
      ms.answer = answer
      sent.length = 0
      const meant: string[] = []
      await page.context().clearCookies()
      await open(page, await made(request, 8))
      if (by === 'key') await slots(page).first().focus()
      while (meant.length < 7) {
        const entry = by === 'key' ? await focused(page) : (await onScreen(page))[0]
        expect(entry).toBeTruthy()
        const at = await spotOn(page, entry, true)
        meant.push(entry)
        await presses(page)
        await twice(page, gap, () => by === 'key' ? page.keyboard.press('Enter') : press(page, ...at, isMobile))
        await look(page)
        const [first, second] = await presses(page), where = `answer ${answer} ms, ${gap} ms apart, pick ${meant.length}: ${JSON.stringify(second)}`
        const seen = second.gap >= 475 && second.since >= 300, unseen = second.gap < 475 || second.since < 230
        // Only in another match is it a new pick, also when that has the same entry. If the answer comes later than the second press,
        // that one is still in the first match, on the pick being saved, and nothing more may be sent.
        if (second.on && second.match !== first.match) {
          if (seen) onNew.seen++
          if (unseen) onNew.unseen++
          // Between the two it may do either.
          if (seen || (!unseen && sent.length > meant.length)) meant.push(second.on)
        }
        expect(sent, where).toEqual(meant)
        await counted(page, meant.length, 8)
        await look(page)
      }
    }
    // If every answer came late, nothing above was about a new match. Only keys are sure to meet one: where it comes for a tap depends on the screen.
    if (by === 'key') {
      expect(onNew.seen, 'second presses on a new match that could be seen').toBeGreaterThan(0)
      expect(onNew.unseen, 'second presses on a new match that couldn’t be seen yet').toBeGreaterThan(0)
    }
  })

  test(`someone who looks for 0.3 s and then picks loses nothing, by ${by}`, async ({ page, request, isMobile }) => {
    test.setTimeout(200_000)
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
    const ms = { answer: 0 }, sent = await slowly(page, ms)
    for (const motion of ['no-preference', 'reduce'] as const) for (const answer of [200, 400]) {
      ms.answer = answer
      sent.length = 0
      const meant: string[] = []
      await page.emulateMedia({ reducedMotion: motion })
      await page.context().clearCookies()
      await open(page, await made(request, 16))
      if (by === 'key') await slots(page).first().focus()
      await presses(page)
      for (let n = 1; n < 16; n++) {
        await look(page)
        const entry = by === 'key' ? await focused(page) : (await onScreen(page))[0]
        meant.push(entry)
        if (by === 'key') await page.keyboard.press('Enter')
        else await press(page, ...await spotOn(page, entry, true), isMobile)
        const where = `motion ${motion}, answer ${answer} ms, pick ${n}`
        await expect.poll(() => sent, where).toEqual(meant)
        await counted(page, n, 16)
      }
      // They were quick ones: most came within half a second of the page coming to rest.
      const since = (await presses(page)).map(p => p.since).sort((a, b) => a - b)
      expect(since[0]).toBeGreaterThanOrEqual(300)
      expect(since[7]).toBeLessThan(500)
    }
  })
}

/** Picks the first entry on screen and has `what` come `below` px under that spot as soon as the pick is shown as saved. Says where, and when it picked. */
async function pickAndBring(page: Page, what: string, below: number, touch: boolean) {
  const [entry] = await onScreen(page), [x, y] = await spotOn(page, entry, true), at = [x, y + below] as const
  await page.addStyleTag({ content: `
    .champion-in { animation: none !important }
    body:not(:has([aria-label^="Pick ${entry}"])) ${what} {
      position: fixed !important; left: ${at[0] - 30}px; top: ${at[1] - 22}px; width: 60px; height: 44px; z-index: 99; overflow: hidden;
    }` })
  const start = Date.now()
  await press(page, x, y, touch)
  await page.waitForFunction(([what, x, y]) => !!document.elementFromPoint(x, y)?.closest(what), [what, ...at] as const, { polling: 10 })
  return { at, start }
}
/**
 * Picks, and taps the same spot again `gap` ms after that, when `what` has come there. Where a link really comes to stand depends on the
 * fonts and the size of the screen; this way it is under the finger on every computer. Says where the finger is, or nothing if this
 * computer was later than `limit`: then the second tap may count. Both are counted from the pick, or from `since` if that is given.
 */
async function pickThenTap(page: Page, what: string, gap: number, limit: number, touch: boolean, since?: Promise<number>) {
  const { at, start: picked } = await pickAndBring(page, what, 0, touch), start = await since ?? picked
  await page.waitForTimeout(Math.max(0, start + gap - Date.now()))
  await press(page, ...at, touch)
  const took = Date.now() - start
  if (took <= limit) return at
  console.log(`This computer was late, not judged: ${what}, ${took} ms`)
}
const TOP_AND_FOOT = ['nav a[href="/"]', 'nav a[href="/browse"]', 'nav a[href="/create"]', 'footer a[href="/privacy"]', 'footer a[href="/terms"]', '[data-testid="share-btn"]', '[data-testid="report-btn"]']
const RESULT = ['a[href="/create"]', 'a[href="/browse"]', 'button'].map(w => `[data-testid="champion-panel"] ${w}`)
for (const { when, before, answer, gaps, limit, all } of [
  { when: 'the last pick', before: 6, answer: 100, gaps: [500, 700], limit: 1000, all: [...RESULT, ...TOP_AND_FOOT] },
  { when: 'a pick that brings the next match over', before: 2, answer: 60, gaps: [250], limit: 450, all: TOP_AND_FOOT },
]) {
  test(`a second tap after ${when} presses no link or button that came under the finger, and a later one does`, async ({ page, request, isMobile }) => {
    test.skip(!isMobile && before < 6, 'there the next match is on screen already')
    test.setTimeout(240_000)
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }))
    await slowly(page, { answer })
    let late = 0
    for (const what of all) for (const gap of what === RESULT[0] ? gaps : gaps.slice(-1)) {
      const where = `${what}, ${gap} ms`
      await page.context().clearCookies()
      await open(page, await made(request, 8))
      for (let n = 1; n <= before; n++) {
        await press(page, ...await spotOn(page, (await onScreen(page))[0], true), isMobile)
        await counted(page, n, 8)
        await look(page)
      }
      const here = page.url(), at = await pickThenTap(page, what, gap, limit, isMobile)
      if (!at) { expect(++late, 'too slow to tell').toBeLessThanOrEqual(2); continue }
      await page.waitForTimeout(300) // a link would have left by now
      const left = page.url() !== here
      // All of them are tried, so a failed run says which ones.
      expect.soft(left ? `left for ${new URL(page.url()).pathname}` : {
        said: await page.getByTestId('busy-msg').innerText(), asks: await page.getByRole('dialog').isVisible(), shared: await page.getByTestId('share-msg').innerText(),
      }, where).toEqual({
        said: what.includes('a[href') ? 'The second press came too quickly, so the link wasn’t opened.' : 'The second press came too quickly and wasn’t counted.', asks: false, shared: '',
      })
      if (left) continue
      await counted(page, before + 1, 8)
      // Someone who has seen it and means it.
      await look(page)
      // look() waits until 480 ms after the tap before. The result may have come just before that one, and needs a whole second.
      await page.waitForTimeout(700)
      await press(page, ...at, isMobile)
      const href = /href="(.+)"/.exec(what)?.[1]
      if (href) await expect.poll(() => new URL(page.url()).pathname, what).toBe(href)
      else if (what.includes('report')) await expect(page.getByRole('dialog')).toBeVisible()
      else await expect(page.getByTestId('share-msg'), what).not.toHaveText('')
    }
  })
}

for (const arrives of [300, 600]) {
  test(`what the crowd picked, ${arrives} ms after the result, makes the wait for a link there no longer`, async ({ page, request, baseURL, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
    await slowly(page, { answer: 100 })
    await page.route(/crowd=1/, async r => { await new Promise(d => setTimeout(d, arrives)); await r.fallback() })
    let here = '', at: Awaited<ReturnType<typeof pickThenTap>>
    // A try in which the crowd's part came too late shows nothing, so then another visitor plays. More than two of them fail the flow.
    for (let late = 0; !at; late++) {
      expect(late, 'too slow to tell').toBeLessThanOrEqual(2)
      // On a shared bracket the cookie says whose picks they are. The site marks it Secure and this copy has no https, so WebKit on
      // Linux refuses it and each pick would be a new visitor's. So this visitor arrives with a visit, in a cookie without that mark.
      const visit = /rw_session=([^;]+)/.exec((await request.get('/api/session', { headers: { Cookie: '' } })).headers()['set-cookie'])![1]
      await page.context().clearCookies()
      await page.context().addCookies([{ name: 'rw_session', value: visit, url: baseURL }])
      await open(page, '/b/5llvIfiKzIuu') // a shared bracket of 8
      for (let n = 1; n <= 6; n++) {
        await press(page, ...await spotOn(page, (await onScreen(page))[0], true), isMobile)
        await counted(page, n, 8)
        await look(page)
      }
      here = page.url()
      // The link comes under the finger together with the crowd's part. The time is counted from the result, as the page does: the
      // answer to the last pick may be late.
      const result = page.waitForFunction(() => document.querySelector('[data-testid="champion-panel"]') && Date.now()).then(r => r.jsonValue() as Promise<number>)
      at = await pickThenTap(page, `main:has([data-testid="crowd-panel"]) ${RESULT[0]}`, 720, 900, isMobile, result)
    }
    await expect(page.getByTestId('busy-msg')).toContainText('wasn’t opened')
    expect(page.url()).toBe(here)
    await page.waitForTimeout(480) // after the last tap, so not a repeat of that one
    await press(page, ...at, isMobile)
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 3000 }).toBe('/create')
  })
}

test('a link of the result somewhere else than the last pick opens at once', async ({ page, request, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 667 })
  await slowly(page, { answer: 100 })
  for (const what of RESULT.slice(0, 2)) {
    await page.context().clearCookies()
    await open(page, await made(request, 8))
    for (let n = 1; n <= 6; n++) {
      await press(page, ...await spotOn(page, (await onScreen(page))[0], true), isMobile)
      await counted(page, n, 8)
      await look(page)
    }
    await press(page, ...(await pickAndBring(page, what, 80, isMobile)).at, isMobile)
    await expect.poll(() => new URL(page.url()).pathname).toBe(/href="(.+)"/.exec(what)![1])
  }
})

test('after the page has moved: another spot counts as soon as it stops, the same spot, tapped on and on, says it didn’t and counts a moment later', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'fingers')
  await page.setViewportSize({ width: 375, height: 667 })
  const sent = await slowly(page, { answer: 100 })
  /** Plays until the page has just brought the next match over, right under the finger, which taps on `times` times. */
  const underTheFinger = async (times = 1) => {
    sent.length = 0
    await open(page, await made(request, 8))
    for (const [n, name] of ['Item 1', 'Item 3', 'Item 1'].entries()) {
      if (n) await look(page)
      const b = (await page.getByRole('button', { name: `Pick ${name}`, exact: true }).boundingBox())!
      // Near its left edge, the next match stops right under the finger.
      const at = [b.x + 14, b.y + b.height / 2] as const
      await repeat(page, n === 2 ? times : 1, 250, () => press(page, ...at, true))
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
  const at = await underTheFinger(8)
  await expect(page.getByTestId('busy-msg')).toContainText('wasn’t counted')
  expect(sent).toHaveLength(3)
  await look(page)
  await press(page, ...at, true)
  await expect.poll(() => sent).toHaveLength(4)

  const again = await underTheFinger()
  const spots = await Promise.all((await onScreen(page)).map(async name => ({ name, at: await centre(page, name) })))
  const away = spots.find(s => Math.hypot(s.at[0] - again[0], s.at[1] - again[1]) > 60)!
  await press(page, ...away.at, true)
  await expect.poll(() => sent).toEqual(['Item 1', 'Item 3', 'Item 1', away.name])
  await expect(page.getByTestId('busy-msg')).toHaveText('')
})

test('Enter pressed two, three or five times, or held down, picks once', async ({ page, request, browserName }) => {
  test.setTimeout(300_000)
  const ms = { answer: 0 }, sent = await slowly(page, ms), slow: string[] = []
  for (const answer of [60, 400]) for (const [times, gap] of [...REPEATS, [1, 0]]) {
    ms.answer = answer
    sent.length = 0
    let meant: string[] = []
    await page.context().clearCookies()
    await open(page, await made(request, 8))
    await slots(page).first().focus()
    while (meant.length < 7) {
      const where = `${browserName}, answer ${answer} ms, ${gap ? `${times} times, ${gap} ms apart` : 'held'}, pick ${meant.length + 1}`
      meant.push(await focused(page))
      await presses(page)
      if (gap) await repeat(page, times, gap, () => page.keyboard.press('Enter'))
      else { // held: the browser repeats the key
        for (let i = 0; i < 20; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(40) }
        await page.keyboard.up('Enter')
      }
      await look(page)
      const { ok, gaps } = await quick(page, slow, where)
      if (ok) expect(sent, `${where}, really ${gaps}`).toEqual(meant)
      else meant = [...sent]
      await counted(page, meant.length, 8)
      await look(page)
    }
  }
})

test('a key pressed in the instant between a pick being shown as saved and focus moving on is part of the repeat', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const sent = await slowly(page, { answer: 400 })
  await open(page, await made(request, 8))
  await slots(page).first().focus()
  // Nothing has focus in that instant, so the key goes to the whole document.
  await page.evaluate(() => {
    const seen = new MutationObserver(() => {
      if (document.querySelector('[aria-label="Pick Item 1"], [aria-label="Pick Item 1, saving"]')) return
      seen.disconnect()
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      document.title = `pressed with ${document.activeElement?.getAttribute('aria-label') ?? 'nothing'} in focus`
    })
    seen.observe(document.querySelector('[role="region"]')!, { subtree: true, childList: true, attributes: true })
  })
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.title === 'pressed with nothing in focus')
  await page.waitForTimeout(280)
  await presses(page)
  await page.keyboard.press('Enter')
  const [last] = await presses(page)
  await look(page)
  expect(last.gap).toBeLessThan(475) // so a repeat, though there was time to look
  expect(sent).toEqual(['Item 1'])
  await expect(page.getByTestId('busy-msg')).toContainText('wasn’t counted')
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

test('a report that failed can be sent again at once, tapped as fast as you like', async ({ page, request, isMobile }) => {
  let reports = 0
  await page.route('**/report', r => r.fulfill({ status: reports++ ? 200 : 500, body: '{}' }))
  await open(page, await made(request, 8))
  const middle = async (id: string) => { const b = (await page.getByTestId(id).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
  for (const n of [1, 2]) {
    await press(page, ...await middle('report-btn'), isMobile)
    await press(page, ...await middle('report-send'), isMobile)
    await expect(page.getByTestId('report-msg')).toHaveText(n === 1 ? /didn’t send/ : 'Reported') // until then the first is still on its way
    expect(reports).toBe(n)
  }
  // By key, a repeat that is held back says so.
  await open(page, await made(request, 8))
  await page.getByTestId('report-btn').focus()
  await page.keyboard.press('Enter')
  await page.getByTestId('report-send').focus() // in Safari's engine Tab passes buttons by
  await twice(page, 150, () => page.keyboard.press('Enter'))
  await expect(page.getByTestId('busy-msg')).toContainText('wasn’t counted')
  expect(reports).toBe(3)
})

test('a tap in the instant between a pick being saved and the page showing it sends nothing', async ({ page, request }) => {
  const sent = await slowly(page, { answer: 0 })
  // Taps once, when all that follows from the answer has run but the page hasn't been drawn again.
  await page.addInitScript(() => {
    const read = Response.prototype.json
    let first = true
    Response.prototype.json = async function () {
      const data = await read.call(this) as { ok?: boolean }
      const tap = (after: number): void => {
        if (after) return queueMicrotask(() => tap(after - 1))
        const entry = document.querySelector(`[aria-label="Pick ${(window as unknown as { tapped: string }).tapped}"]`)
        document.title = entry ? 'still open' : 'gone'
        entry?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
      }
      if (data.ok && first) { first = false; tap(200) }
      return data
    }
  })
  for (const [n, tapped] of ['Item 2', 'Item 1'].entries()) {
    await open(page, await made(request, 8))
    await page.evaluate(tapped => Object.assign(window, { tapped }), tapped)
    await page.getByRole('button', { name: 'Pick Item 1', exact: true }).click()
    await counted(page, 1, 8)
    await expect(page).toHaveTitle('still open') // so it was made in that instant
    await page.waitForTimeout(500)
    expect(sent, `then ${tapped}`).toEqual(Array(n + 1).fill('Item 1'))
    await expect(page.getByTestId('busy-msg')).toHaveText(tapped === 'Item 1' ? '' : /wasn’t counted/)
  }
})

test('a second tap that is down when the answer comes: the page goes on once the finger is up, and picks nothing', async ({ page, request, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'only here can a finger stay down')
  await page.setViewportSize({ width: 667, height: 375 })
  for (const motion of ['reduce', 'no-preference'] as const) {
    await page.emulateMedia({ reducedMotion: motion })
    const sent = await slowly(page, { answer: 300 }), cdp = await page.context().newCDPSession(page)
    await open(page, await made(request, 16))
    for (let n = 1; n < 16; n++) {
      const [entry] = await onScreen(page), where = `motion ${motion}, pick ${n}`
      expect(entry, where).toBeTruthy()
      const [x, y] = await spotOn(page, entry, true)
      await press(page, x, y, true)
      await page.waitForTimeout(150)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await counted(page, n, 16)
      await page.waitForTimeout(100)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await look(page)
      expect(sent, where).toHaveLength(n)
    }
    await page.unroute('**/api/brackets/*')
  }
})

test('the next match comes on screen even if the browser drops the scroll to it, as WebKit does now and then', async ({ page, request, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 667, height: 375 })
  await page.addInitScript(() => {
    const scroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (how) { if ((how as ScrollIntoViewOptions).behavior !== 'smooth') scroll.call(this, how) }
  })
  for (const by of ['tap', 'key']) {
    await open(page, await made(request, 16))
    if (by === 'key') await slots(page).first().focus()
    for (let n = 1; n < 16; n++) {
      const [entry] = await onScreen(page)
      if (by === 'key') await page.keyboard.press('Enter')
      else await press(page, ...await spotOn(page, entry, false), isMobile)
      await counted(page, n, 16)
      if (n < 15) await expect.poll(() => onScreen(page), `by ${by}, after pick ${n}`).not.toHaveLength(0)
      await look(page)
    }
  }
})

test('the Report question is a small box in the middle', async ({ page, request }) => {
  await open(page, await made(request, 8))
  await page.getByTestId('report-btn').click()
  const box = (await page.getByRole('dialog', { name: 'Report this bracket?' }).boundingBox())!, width = page.viewportSize()!.width
  expect(box.width).toBeLessThanOrEqual(Math.min(360, width - 32))
  expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(10)
})
