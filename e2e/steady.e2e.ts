// The bracket stays where it is while things come and go around it, and the visitor is taken to the next match.
import { expect, test, type Page } from '@playwright/test'
import { centre, counted, firstAt, look, made, onScreen, open, press, saved, slots, still } from './bracket'

const WIDTHS: [number, number][] = [[375, 812], [390, 664], [768, 1024], [1280, 800]]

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
        await look(page)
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
    await look(page)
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

test('after Try again the page goes on to the next match as after any pick, but not if the visitor has scrolled away', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'a small screen')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const left = () => page.getByRole('region', { name: 'Bracket' }).evaluate(e => Math.round(e.scrollLeft))
  for (const [away, halfOff] of [[false, false], [true, false], [false, true]]) {
    await page.context().clearCookies()
    await open(page, await made(request, 8))
    for (const n of [1, 3]) { await press(page, ...await centre(page, `Item ${n}`), true); await counted(page, (n + 1) / 2, 8); await look(page) }
    await page.route('**/api/brackets/*', r => r.request().method() === 'PUT' ? r.fulfill({ status: 500, body: '{}' }) : r.fallback())
    // Nothing else is open on this side, so this pick has somewhere to go.
    if (!halfOff) await press(page, ...await centre(page, 'Item 1'), true)
    else {
      // Tapped on what shows of it, with more than half past the left edge.
      const entry = page.getByRole('button', { name: 'Pick Item 1', exact: true })
      await page.getByRole('region', { name: 'Bracket' }).evaluate((e, x) => { e.scrollLeft += x }, await entry.evaluate(e => { const r = e.getBoundingClientRect(); return r.x + r.width * 0.7 }))
      await look(page)
      const box = (await entry.boundingBox())!
      expect(box.x + box.width / 2).toBeLessThan(0)
      await press(page, box.x + box.width - 10, box.y + box.height / 2, true)
    }
    await expect(page.getByTestId('vote-retry')).toBeVisible()
    await page.unroute('**/api/brackets/*')
    if (away) await page.getByRole('region', { name: 'Bracket' }).evaluate(e => { e.scrollLeft = 500 })
    const before = await left()
    await look(page)
    await page.getByTestId('vote-retry').tap()
    await counted(page, 3, 8)
    if (!away) await expect.poll(() => onScreen(page)).not.toHaveLength(0)
    else {
      await page.waitForTimeout(500)
      expect(await left()).toBe(before)
    }
  }
})

test('the bracket page, Browse and Create link to privacy and terms, big enough to tap', async ({ page, request }) => {
  for (const path of [await made(request, 8), '/browse', '/create']) {
    await page.goto(path)
    for (const name of ['Privacy', 'Terms']) {
      const link = page.getByRole('contentinfo').getByRole('link', { name })
      await expect(link, path).toHaveAttribute('href', `/${name.toLowerCase()}`)
      const box = (await link.boundingBox())!
      expect(Math.min(box.width, box.height), `${name} on ${path}`).toBeGreaterThanOrEqual(44)
    }
  }
})

test('on a touch screen, Create bracket on privacy and terms is big enough to tap', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'fingers')
  for (const path of ['/privacy', '/terms']) {
    await page.goto(path)
    const box = (await page.getByRole('link', { name: 'Create bracket' }).boundingBox())!
    expect(box.height, path).toBeGreaterThanOrEqual(44)
  }
})

test('look() waits for a change the page has made since its last frame', async ({ page, request, isMobile }) => {
  test.skip(!isMobile, 'the bracket has to be wider than the screen')
  await open(page, await made(request, 8))
  await page.waitForTimeout(600)
  // Frames far apart, as on a busy computer.
  await page.evaluate(() => { window.requestAnimationFrame = f => window.setTimeout(() => f(performance.now()), 150) })
  await page.waitForTimeout(100)
  const began = Date.now()
  await page.getByRole('region', { name: 'Bracket' }).evaluate(e => { e.scrollLeft = 100 })
  await look(page)
  expect(Date.now() - began).toBeGreaterThanOrEqual(300)
})

for (const [width, height] of [[375, 812], [1280, 720]] as const) {
  test(`Try again by keyboard leaves focus on a match that is on screen, at ${width} px`, async ({ page, request, isMobile }) => {
    test.skip(isMobile !== width < 1000, 'each width once')
    test.setTimeout(240_000)
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    let fail = false
    const sent: string[] = []
    await page.route('**/api/brackets/*', r => {
      if (r.request().method() !== 'PUT') return r.fallback()
      sent.push(r.request().postDataJSON().winner.name)
      return fail ? r.fulfill({ status: 500, body: '{}' }) : r.fallback()
    })
    await open(page, await made(request, 32))
    await slots(page).first().focus()
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.replace('Pick ', '') ?? '')
    const retry = page.getByTestId('vote-retry')
    for (let n = 1; n < 31; n++) {
      // This Enter votes in the match the last round of the loop left focus on, which was checked to be on screen.
      const entry = await focused(), where = `pick ${n}, ${entry}`
      fail = true
      sent.length = 0
      await page.keyboard.press('Enter')
      await expect(retry, where).toBeVisible()
      expect(sent, where).toEqual([entry])
      fail = false
      for (let i = 0; i < 80 && !await retry.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Shift+Tab')
      await expect(retry, where).toBeFocused()
      await look(page)
      await page.keyboard.press('Enter')
      await counted(page, n, 32)
      await expect(page.locator('[data-testid="vote-slot"]:focus'), where).toHaveCount(1)
      await look(page)
      expect(await onScreen(page), where).toContain(await focused())
    }
  })
}

const SIZES = [[375, 812], [1280, 720]] as const
const scrolledTo = (page: Page) => page.evaluate(() => [Math.round(scrollY), Math.round(document.querySelector('[role="region"]')!.scrollLeft)])
/** Saves a pick only when told to, and fails it if told to. */
async function held(page: Page) {
  const picks = { sent: [] as string[], fail: false, hold: undefined as Promise<void> | undefined }
  await page.route('**/api/brackets/*', async r => {
    if (r.request().method() !== 'PUT') return r.fallback()
    picks.sent.push(r.request().postDataJSON().winner.name)
    await picks.hold
    return picks.fail ? r.fulfill({ status: 500, body: '{}' }) : r.fallback()
  })
  return picks
}

for (const [width, height] of SIZES) for (const motion of ['reduce', 'no-preference'] as const) {
  test(`by keyboard, after scrolling away during a save, Enter first shows the match and then picks, at ${width} px (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(isMobile !== width < 1000, 'each width once')
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: motion })
    const picks = await held(page)
    for (const again of [false, true]) {
      await page.context().clearCookies()
      await open(page, await made(request, 32))
      await slots(page).first().focus()
      picks.sent.length = 0
      if (again) {
        picks.fail = true
        await page.keyboard.press('Enter')
        await expect(page.getByTestId('vote-retry')).toBeVisible()
        picks.fail = false
        for (let i = 0; i < 80 && !await page.getByTestId('vote-retry').evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Shift+Tab')
        await look(page)
      }
      let save = () => {}
      picks.hold = new Promise(done => { save = done })
      picks.sent.length = 0
      await page.keyboard.press('Enter')
      await expect.poll(() => picks.sent).toHaveLength(1)
      // Away from where the next match is: by wheel, or by keys.
      if (motion === 'reduce') {
        await page.mouse.move(width / 2, height / 2)
        await page.mouse.wheel(4000, 4000)
      } else {
        for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight')
        await page.keyboard.press('PageDown')
      }
      await still(page)
      const away = await scrolledTo(page)
      save()
      picks.hold = undefined
      await counted(page, 1, 32)
      await look(page)
      const where = again ? 'after Try again' : 'after a pick'
      expect(await scrolledTo(page), where).toEqual(away)
      const next = page.locator('[data-testid="vote-slot"]:focus')
      await expect(next, where).toHaveCount(1)
      await expect(next, where).not.toBeInViewport()

      await page.keyboard.press('Enter')
      await expect(next, where).toBeInViewport()
      await expect(page.getByTestId('busy-msg'), where).toContainText('off screen')
      expect(picks.sent, where).toHaveLength(1)
      await look(page)
      await page.keyboard.press('Enter')
      await expect.poll(() => picks.sent.length, where).toBe(2)
      await counted(page, 2, 32)
    }
  })
}

for (const [width, height] of SIZES) for (const motion of ['reduce', 'no-preference'] as const) {
  test(`Try again pressed twice after scrolling away leaves the page where it is, at ${width} px (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(isMobile !== width < 1000, 'each width once')
    test.setTimeout(180_000)
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: motion })
    const path = await made(request, 64)
    await page.goto(path)
    // All of the left side but its last match, so what is open after that one is far off.
    await page.evaluate(async () => {
      const id = (await (await fetch('/api/brackets')).json() as { brackets: { id: string; share_token: string }[] }).brackets.find(b => location.pathname.endsWith(b.share_token))!.id
      let data = (await (await fetch(`/api/brackets/${id}`)).json() as { bracket: { data: any } }).bracket.data
      for (let round = 0; round < data.left.length - 1; round++) for (let matchIdx = 0; matchIdx < data.left[round].length; matchIdx++) {
        const answer = await fetch(`/api/brackets/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side: 'left', round, matchIdx, winner: data.left[round][matchIdx].top }) })
        data = (await answer.json() as { bracket: any }).bracket
      }
    })
    const picks = await held(page)
    await open(page, path)
    const entry = page.getByRole('button', { name: 'Pick Item 1', exact: true }), retry = page.getByTestId('vote-retry')
    await entry.scrollIntoViewIfNeeded()
    await look(page)
    picks.fail = true
    const box = (await entry.boundingBox())!
    await press(page, box.x + box.width / 2, box.y + box.height / 2, isMobile)
    await expect(retry).toBeVisible()
    await page.mouse.move(width / 2, height / 2)
    await page.mouse.wheel(0, -4000)
    await still(page)
    await expect(entry).not.toBeInViewport()
    const away = await scrolledTo(page)
    const tryAgain = async () => { const b = (await retry.boundingBox())!; await look(page); await press(page, b.x + b.width / 2, b.y + b.height / 2, isMobile) }
    await tryAgain()
    await expect.poll(() => picks.sent).toHaveLength(2)
    await expect(retry).toBeVisible()
    picks.fail = false
    await tryAgain()
    await expect(retry).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Pick Item 1(, saving)?$/ })).toHaveCount(0) // saved, not just being saved
    await page.waitForTimeout(800)
    expect(await scrolledTo(page)).toEqual(away)
  })
}

test('a screen reader’s press on an entry scrolled out of view shows it first', async ({ page, request }) => {
  const picks = await held(page)
  await open(page, await made(request, 32))
  const entry = page.getByRole('button', { name: 'Pick Item 1', exact: true })
  await page.getByRole('region', { name: 'Bracket' }).evaluate(e => { e.scrollLeft = 4000 })
  await expect(entry).not.toBeInViewport()
  // A press with no pointer behind it.
  await entry.dispatchEvent('click')
  await expect(entry).toBeInViewport()
  await expect(page.getByTestId('busy-msg')).toContainText('off screen')
  await page.waitForTimeout(500) // look() doesn't see a click without a pointer, and sooner the next one is a repeat
  expect(picks.sent).toEqual([])
  await look(page)
  await entry.dispatchEvent('click')
  await expect.poll(() => picks.sent).toEqual(['Item 1'])
})

const inFocus = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.replace('Pick ', '') ?? '')
const message = (page: Page) => page.getByTestId('busy-msg')

for (const [width, height] of [[320, 180], [320, 256], [320, 330]] as const) for (const motion of ['reduce', 'no-preference'] as const) {
  test(`a whole bracket by keyboard on a short screen, one press for each pick, at ${width}x${height} (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(isMobile, 'a keyboard')
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: motion })
    const picks = await held(page)
    await open(page, await made(request, 16))
    await slots(page).first().focus()
    for (let n = 1; n < 16; n++) {
      await look(page)
      const entry = await inFocus(page)
      expect(await onScreen(page), `pick ${n}`).toContain(entry)
      await page.keyboard.press('Enter')
      await expect.poll(() => picks.sent.length, `pick ${n}, ${entry}`).toBe(n)
      await counted(page, n, 16)
    }
  })
}

test('on a short screen a match is brought clear of the bars and of the message, from above and from below', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'a keyboard')
  for (const height of [180, 200, 256, 310, 311, 330]) for (const from of ['above', 'below']) {
    const where = `${height} px, from ${from}`
    await page.setViewportSize({ width: 320, height })
    await open(page, await made(request, 16))
    const entry = page.getByRole('button', { name: 'Pick Item 9', exact: true })
    await entry.evaluate((e, down) => { e.focus({ preventScroll: true }); scrollTo(0, down ? document.body.scrollHeight : 0) }, from === 'below')
    await page.keyboard.press('Enter')
    await expect(message(page), where).toContainText('off screen')
    await look(page)
    expect(await onScreen(page), where).toEqual(expect.arrayContaining(['Item 9', 'Item 10']))
    const said = (await message(page).boundingBox())!, match = (await entry.locator('..').boundingBox())!
    expect(match.y, where).toBeGreaterThanOrEqual(0)
    expect(match.y + match.height, where).toBeLessThanOrEqual(said.y)
  }
})

for (const [width, height] of SIZES) for (const motion of ['reduce', 'no-preference'] as const) {
  test(`a quick second press on a match just brought on screen doesn’t pick, at ${width} px (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(isMobile !== width < 1000, 'each width once')
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: motion })
    const picks = await held(page)
    await open(page, await made(request, 32))
    const entry = page.getByRole('button', { name: 'Pick Item 1', exact: true }), region = page.getByRole('region', { name: 'Bracket' })
    const click = () => entry.dispatchEvent('click')
    const enter = () => page.keyboard.press('Enter'), space = () => page.keyboard.press('Space')
    for (const [first, second] of [[enter, enter], [enter, space], [click, click]]) for (const gap of [60, 200]) {
      await entry.evaluate(e => e.focus({ preventScroll: true }))
      await region.evaluate(e => { e.scrollLeft = 4000 })
      await look(page)
      await expect(entry).not.toBeInViewport()
      await first()
      await page.waitForTimeout(gap)
      await second()
      await look(page)
      await page.waitForTimeout(500) // look() doesn't see a click without a pointer
      await expect(entry).toBeInViewport({ ratio: 1 })
      expect(picks.sent, `${gap} ms`).toEqual([])
    }
    await enter()
    await expect.poll(() => picks.sent).toEqual(['Item 1'])
  })

  test(`a match scrolled out of view again is shown again before a press picks, at ${width} px (motion: ${motion})`, async ({ page, request, isMobile }) => {
    test.skip(isMobile !== width < 1000, 'each width once')
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: motion })
    const picks = await held(page)
    await open(page, await made(request, 32))
    const entry = page.getByRole('button', { name: 'Pick Item 1', exact: true })
    await entry.focus()
    await page.mouse.move(width / 2, height / 2)
    // Sideways; up, off the top; and up, with its middle under the bars there.
    for (const away of [async () => page.mouse.wheel(4000, 0), async () => page.mouse.wheel(0, 4000), async () => page.mouse.wheel(0, (await entry.boundingBox())!.y - 60)]) {
      await away()
      await still(page)
      await look(page)
      expect(await onScreen(page)).not.toContain('Item 1')
      await page.keyboard.press('Enter')
      await look(page)
      expect(await onScreen(page)).toContain('Item 1')
      expect(picks.sent).toEqual([])
    }
    // The message goes with the pick, well before its own time is up.
    await expect(message(page)).toContainText('off screen')
    await page.keyboard.press('Enter')
    await expect.poll(() => picks.sent).toEqual(['Item 1'])
    await expect(message(page)).toHaveText('', { timeout: 1500 })
  })
}

test('a match that something still lies over picks on the second press', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'a keyboard')
  await page.setViewportSize({ width: 320, height: 180 })
  const picks = await held(page)
  await open(page, await made(request, 16))
  await page.getByTestId('human-check').evaluate(e => { const box = document.createElement('div'); box.style.cssText = 'width:300px;height:170px;background:#ccc'; e.appendChild(box) })
  await slots(page).first().focus()
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('off screen')
  await look(page)
  expect(await onScreen(page)).toEqual([])
  expect(picks.sent).toEqual([])
  await page.keyboard.press('Enter')
  await expect.poll(() => picks.sent).toEqual(['Item 1'])
})

test('the message is said again for a second match that was off screen', async ({ page, request }) => {
  await open(page, await made(request, 32))
  await message(page).evaluate(e => {
    const said: string[] = (window as unknown as { said: string[] }).said = []
    new MutationObserver(() => said.push(e.textContent ?? '')).observe(e, { childList: true, characterData: true, subtree: true })
  })
  for (const item of ['Item 1', 'Item 9']) {
    await page.getByRole('region', { name: 'Bracket' }).evaluate(e => { e.scrollLeft = 4000 })
    const entry = page.getByRole('button', { name: `Pick ${item}`, exact: true })
    await expect(entry).not.toBeInViewport()
    await entry.dispatchEvent('click')
    await look(page)
    await expect(message(page)).toContainText('off screen')
  }
  const text = 'That match was off screen. Press again to pick.'
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([text, '', text])
})
