// Everything is found the way a visitor finds it, by role and visible words, so a change of layout
// or framework doesn't break these flows but a change in what the site does will.
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type Request, type Route } from '@playwright/test'
import type { BracketData, Team } from '../src/lib/types'
import { look } from './bracket'
import { ANSWER, createForm } from './create-form'

const ITEMS = ['Pretzels', 'Popcorn', 'Nachos', 'Olives', 'Peanuts', 'Crackers', 'Hummus', 'Grapes']

const BREAKFAST = 'GDTXcw2gF6DQ' // Best Breakfast Foods, 16 items
const MOVIES = '5llvIfiKzIuu' // Best Animated Movies of All Time, 8 items

let trouble: string[] = []
/** Notes every page error, failed response and request to another address; any of them fails the test. */
async function watch(context: BrowserContext, baseURL: string) {
  await context.route(url => url.origin !== baseURL && url.protocol.startsWith('http'), route => route.abort())
  context.on('request', r => {
    const { origin, protocol } = new URL(r.url())
    if (origin !== baseURL && protocol.startsWith('http')) trouble.push(`tried to reach ${origin}`)
  })
  context.on('console', m => { if (m.type() === 'error') trouble.push(`console: ${m.text()}`) })
  context.on('weberror', e => trouble.push(`page error: ${e.error().message}`))
  context.on('response', r => { if (r.status() >= 400) trouble.push(`${r.status()} ${new URL(r.url()).pathname}`) })
}
test.beforeEach(async ({ context, baseURL }) => { trouble = []; await watch(context, baseURL!) })
test.afterEach(() => expect(trouble).toEqual([]))

/** The site refused this once, and nothing else has gone wrong so far. */
function expectRefusal(status: number, path: string) {
  const rest = trouble.filter(t => t !== `${status} ${path}` && !(t.startsWith('console:') && t.includes(`status of ${status}`)))
  expect(rest).toEqual([])
  expect(trouble).toContain(`${status} ${path}`)
  trouble = []
}

/** Requests made without a page. A redirect is an answer like any other here, never followed. */
const read = (request: APIRequestContext, path: string) => request.get(path, { maxRedirects: 0 })
async function create(request: APIRequestContext, title: string) {
  const r = await request.post('/api/brackets', { data: { title, category: 'Food', size: 8, items: ITEMS }, maxRedirects: 0 })
  expect(r.status()).toBe(201)
  return await r.json() as { id: string; shareToken: string }
}

const slots = (page: Page) => page.getByRole('button', { name: /^Pick / })
const slot = (page: Page, item: string) => page.getByRole('button', { name: `Pick ${item}`, exact: true })
const bracket = (page: Page) => page.getByRole('region', { name: 'Bracket' })
const champion = (page: Page, item: string) => page.getByText(`🏆 Champion: ${item}`)

/** Opens or reloads a page and waits until it has settled, so that a click isn't made before the page can hear it. */
async function open(page: Page, path?: string) {
  await (path ? page.goto(path) : page.reload())
  await page.waitForLoadState('networkidle')
}

/** Picks one item over another and waits for the answer: the loser is out and `open` items can still be picked. */
async function pick(page: Page, item: string, over: string, open: number) {
  await look(page)
  await slot(page, item).click()
  await expect(slot(page, over)).toHaveCount(0)
  await expect(slots(page)).toHaveCount(open)
}

/** Makes the visitor's picks without the page, always the top item, until `left` are still to be made. Then opens it. */
async function pickMost(page: Page, id: string, left: number) {
  await page.goto('/robots.txt') // any light address on the site
  await page.evaluate(async ({ id, left }) => {
    let data = (await (await fetch(`/api/brackets/${id}`)).json() as { bracket: { data: BracketData } }).bracket.data
    const all = data.left.flatMap((round, r) => (['left', 'right'] as const).flatMap(side => round.map((_, i) => [side, r, i] as const)))
    for (const [side, round, matchIdx] of [...all, ['finals', 0, 0] as const].slice(0, data.size - 1 - left)) {
      const winner: Team | null = (side === 'finals' ? data.finals : data[side][round][matchIdx]).top
      const answer = await fetch(`/api/brackets/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side, round, matchIdx, winner }),
      })
      data = (await answer.json() as { bracket: BracketData }).bracket
    }
  }, { id, left })
  await open(page, `/b/${id}`)
}

/** Lets everything the page has queued up run first, on its own thread, however long that takes. No clock is involved. */
const turns = (page: Page) => page.evaluate(async () => {
  for (let i = 0; i < 50; i++) await new Promise(done => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0) })
})

/** Lets the site deal with the next request of this kind, or refuses it, but keeps the answer from the page until `letGo`. */
async function holdNext(page: Page, method: 'GET' | 'PUT', refusal?: number) {
  let taken: Request | undefined, reached = () => {}, letGo = () => {}, over = () => {}
  const atSite = new Promise<void>(done => { reached = done })
  const free = new Promise<void>(done => { letGo = done })
  const answered = new Promise<void>(done => { over = done })
  await page.route('**/api/brackets/*', async (route: Route, request: Request) => {
    if (taken || request.method() !== method) return route.fallback()
    taken = request
    const answer = refusal ? { status: refusal, json: {} } : { response: await route.fetch({ maxRedirects: 0 }) }
    reached()
    await free
    await route.fulfill(answer).catch(() => {}) // the page may have stopped waiting for it
    over()
  })
  return {
    atSite,
    /** Gives the page its answer, and waits until it has arrived there and been acted on. */
    letGo: async () => {
      letGo()
      await answered
      await taken!.response().then(r => r?.finished())
      await turns(page)
    },
  }
}

test('play a bracket to its champion, reloading on the way', async ({ page, request }) => {
  const { shareToken } = await create(request, 'Best snacks')

  await open(page, '/browse')
  await page.getByRole('link', { name: /Best snacks/ }).first().click()
  await expect(page).toHaveURL(new RegExp(`/b/best-snacks-${shareToken}$`))
  await expect(page.getByRole('heading', { name: 'Best snacks' })).toBeVisible()
  await expect(slots(page)).toHaveCount(8)
  for (const item of ITEMS) await expect(slot(page, item)).toBeVisible()

  // First round. A pick closes its matchup; the second winner on a side opens the next one.
  await pick(page, 'Popcorn', 'Pretzels', 6)
  await pick(page, 'Nachos', 'Olives', 6)
  await pick(page, 'Peanuts', 'Crackers', 4)

  await open(page)
  await expect(slots(page)).toHaveCount(4)
  for (const item of ['Popcorn', 'Nachos', 'Hummus', 'Grapes']) await expect(slot(page, item)).toBeVisible()
  await expect(bracket(page).getByText('Popcorn', { exact: true })).toHaveCount(2)
  await expect(bracket(page).getByText('Pretzels', { exact: true })).toHaveCount(1)

  await pick(page, 'Grapes', 'Hummus', 4)
  await pick(page, 'Popcorn', 'Nachos', 2)
  await pick(page, 'Grapes', 'Peanuts', 2)
  await expect(slot(page, 'Popcorn')).toBeVisible()
  await expect(champion(page, 'Grapes')).toHaveCount(0)
  await pick(page, 'Grapes', 'Popcorn', 0)
  await expect(champion(page, 'Grapes')).toBeVisible()

  await open(page)
  await expect(champion(page, 'Grapes')).toBeVisible()
  await expect(slots(page)).toHaveCount(0)
  // Round one, the semifinal, the final and the champion's own place.
  await expect(bracket(page).getByText('Grapes', { exact: true })).toHaveCount(4)
  await expect(bracket(page).getByText('Popcorn', { exact: true })).toHaveCount(3)
  await expect(page.locator('meta[name=description]')).toHaveAttribute('content',
    'Food bracket with 8 teams. Play along and see how your picks compare. · Champion: Grapes')
})

test('picks on a featured bracket stay with the visitor who made them', async ({ page, browser, baseURL }) => {
  await open(page, '/browse')
  await page.getByRole('link', { name: /Best Animated Movies of All Time/ }).click()
  await expect(slots(page)).toHaveCount(8)
  await pick(page, 'WALL-E (2008)', 'Up (2009)', 6)
  await open(page)
  await expect(slots(page)).toHaveCount(6)
  await expect(slot(page, 'Up (2009)')).toHaveCount(0)

  const other = await browser.newContext({ baseURL })
  await watch(other, baseURL!)
  const theirs = await other.newPage()
  await open(theirs, page.url())
  await expect(slots(theirs)).toHaveCount(8)
  await expect(slot(theirs, 'Up (2009)')).toBeVisible()
  await other.close()
})

const LOST = 'Your earlier picks weren’t kept. If this browser blocks cookies, allow them for this site and pick again.'
const said = (page: Page) => page.getByTestId('vote-msg')

/** From here on the browser keeps no cookies. `change` can alter what the site answers to a pick. */
async function keepNoCookies(page: Page, change = (answer: object) => answer) {
  await page.context().clearCookies()
  await page.route('**/api/brackets/*', async (route, request) => {
    if (request.method() !== 'PUT') return route.fallback()
    const response = await route.fetch({ maxRedirects: 0 })
    await page.context().clearCookies() // fetching it has kept them
    const { 'set-cookie': _, ...headers } = response.headers()
    await route.fulfill({ response, headers, json: change(await response.json() as object) })
  })
}

test('a browser that keeps no cookies is told at every pick after the first that the earlier ones weren’t kept', async ({ page, context }) => {
  await keepNoCookies(page)
  await open(page, `/b/${MOVIES}`)
  await pick(page, 'WALL-E (2008)', 'Up (2009)', 6)
  await turns(page)
  await expect(said(page)).toHaveText('')
  for (const [item, over, before] of [
    ['Toy Story (1995)', 'Snow White (1937)', 'Up (2009)'],
    ['Finding Nemo (2003)', 'The Lion King (1994)', 'Snow White (1937)'],
    ['WALL-E (2008)', 'Up (2009)', 'The Lion King (1994)'],
  ]) {
    await pick(page, item, over, 6)
    await expect(slot(page, before)).toBeVisible() // open again: the pick before is gone
    await expect(said(page)).toHaveText(LOST)
  }
  expect(await context.cookies()).toEqual([])
})

test('cookies cleared with the page open: said once, and not again once they are kept', async ({ page, context }) => {
  await open(page, `/b/${MOVIES}`)
  await pick(page, 'WALL-E (2008)', 'Up (2009)', 6)
  await expect(said(page)).toHaveText('')
  await context.clearCookies()
  await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 6)
  await expect(said(page)).toHaveText(LOST)
  await pick(page, 'WALL-E (2008)', 'Up (2009)', 4)
  await expect(said(page)).toHaveText('')
})

test('an answer that doesn’t say whether the visitor is new, as from another version of the site, brings no message', async ({ page }) => {
  await keepNoCookies(page, answer => ({ ...answer, newVisitor: undefined }))
  await open(page, `/b/${MOVIES}`)
  await pick(page, 'WALL-E (2008)', 'Up (2009)', 6)
  await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 6)
  await turns(page)
  await expect(said(page)).toHaveText('')
})

test('on a bracket that everyone fills in together, a browser that keeps no cookies loses nothing and isn’t told so', async ({ page, request }) => {
  const { shareToken } = await create(request, 'Snacks for all')
  await keepNoCookies(page)
  await open(page, `/b/${shareToken}`)
  await pick(page, 'Popcorn', 'Pretzels', 6)
  await pick(page, 'Peanuts', 'Crackers', 4)
  await turns(page)
  await expect(said(page)).toHaveText('')
})

test('a pick changed in another tab, which opens a later match again, isn’t taken for lost picks', async ({ page, context }) => {
  await open(page, `/b/${MOVIES}`)
  await pick(page, 'WALL-E (2008)', 'Up (2009)', 6)
  const tab = await context.newPage()
  await open(tab, `/b/${MOVIES}`)
  await expect(slots(tab)).toHaveCount(6)
  await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 4)
  await pick(page, 'Finding Nemo (2003)', 'The Lion King (1994)', 4)
  await pick(page, 'Toy Story (1995)', 'Finding Nemo (2003)', 2)
  // The other tab still shows the first match open.
  await pick(tab, 'Snow White (1937)', 'Toy Story (1995)', 4)
  await pick(page, 'Spirited Away (2001)', 'Spider-Man: Into the Spider-Verse (2018)', 4)
  await expect(slot(page, 'Snow White (1937)')).toBeVisible() // the semifinal is open again
  await turns(page)
  for (const p of [page, tab]) await expect(said(p)).toHaveText('')
})

test('two tabs that make a visitor’s very first pick at the same moment bring no message, then or later', async ({ page, context, playwright }) => {
  const tab = await context.newPage()
  let waiting = 2, bothThere = () => {}
  const both = new Promise<void>(done => { bothThere = done })
  for (const p of [page, tab]) {
    await open(p, `/b/${MOVIES}`)
    await p.route('**/api/brackets/*', async (route, request) => {
      if (request.method() !== 'PUT') return route.fallback()
      // Each pick leaves before the other's answer is back, so neither has a cookie.
      const apart = await playwright.request.newContext()
      const response = await apart.fetch(request, { maxRedirects: 0 })
      expect(await response.json()).toMatchObject({ newVisitor: true })
      if (!--waiting) bothThere()
      await both
      await route.fulfill({ response })
      await apart.dispose()
    }, { times: 1 })
  }
  await slot(page, 'WALL-E (2008)').click()
  await slot(tab, 'Toy Story (1995)').click()
  await expect(slot(page, 'Up (2009)')).toHaveCount(0)
  await expect(slot(tab, 'Snow White (1937)')).toHaveCount(0)
  for (const p of [page, tab]) { await turns(p); await expect(said(p)).toHaveText('') }
  for (const [p, item, over] of [[page, 'Finding Nemo (2003)', 'The Lion King (1994)'], [tab, 'Spirited Away (2001)', 'Spider-Man: Into the Spider-Verse (2018)']] as const) {
    await look(p)
    await slot(p, item).click()
    await expect(slot(p, over)).toHaveCount(0)
    await turns(p)
    await expect(said(p)).toHaveText('')
  }
})

for (const visit of ['a new visitor', 'a known visitor']) {
  test(`picks whose answers overtake each other after Back and Forward bring no message, for ${visit}`, async ({ page }) => {
    await open(page, '/browse')
    await page.getByRole('link', { name: /Best Animated Movies/ }).click()
    await expect(slots(page)).toHaveCount(8)
    if (visit === 'a known visitor') await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 6)
    const before = await slots(page).count()

    // The first pick is slow to reach the site. The second gets there before it, but its answer comes last.
    let started = () => {}, go = () => {}
    const onItsWay = new Promise<void>(done => { started = done }), free = new Promise<void>(done => { go = done })
    await page.route('**/api/brackets/*', async (route, request) => {
      if (request.method() !== 'PUT') return route.fallback()
      started()
      await free
      await route.continue()
    }, { times: 1 })
    await look(page)
    await slot(page, 'Up (2009)').click()
    await onItsWay
    await page.goBack()
    await expect(page).toHaveURL(/\/browse$/)
    await page.goForward()
    await expect(slots(page)).toHaveCount(before)
    const second = await holdNext(page, 'PUT')
    await look(page)
    await slot(page, 'Finding Nemo (2003)').click()
    await second.atSite
    go()
    await expect(slot(page, 'WALL-E (2008)')).toHaveCount(0) // the first pick's answer is on screen
    // Once both have their answer and any message is set, the page reads the bracket again.
    const readAgain = page.waitForResponse(r => r.request().method() === 'GET' && r.url().endsWith(`/api/brackets/${MOVIES}`))
    await second.letGo()
    await readAgain
    await turns(page)
    await expect(said(page)).toHaveText('')
  })
}

test('a visit that has ended still shows its picks', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'rw_session', value: 'a-visit-that-has-ended', url: baseURL }]) // from seed.sql
  await open(page, '/browse')
  await page.getByRole('link', { name: /Best Animated Movies of All Time/ }).click()
  // Two first-round picks closed two matchups and opened the next one.
  await expect(slots(page)).toHaveCount(6)
  const [one, two] = ['Spider-Man: Into the Spider-Verse (2018)', 'WALL-E (2008)']
  await expect(slot(page, one)).toBeVisible()
  await expect(slot(page, two)).toBeVisible()
  await expect(slot(page, 'Spirited Away (2001)')).toHaveCount(0)
  await open(page)
  await expect(slots(page)).toHaveCount(6)
  await expect(slot(page, one)).toBeVisible()
})

test('every form of a bracket’s address opens it, on the list or not, and an unknown one is a 404', async ({ page, request }) => {
  // From seed.sql: a bracket that is off the list.
  const [id, shareToken] = ['QuietSnacks1', 'quiet-tk_1']
  for (const address of [`quiet-snacks-${shareToken}`, `an-older-title-${shareToken}`, shareToken, id]) {
    const answer = await read(request, `/b/${address}`)
    expect(answer.status(), address).toBe(200)
    expect(await answer.text(), address).toContain('Quiet snacks')
  }
  expect((await read(request, '/b/nothing-here')).status()).toBe(404)

  await open(page, '/browse')
  await expect(page.getByRole('link', { name: /Best Animated Movies/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Quiet snacks/ })).toHaveCount(0)
  await open(page, `/b/${shareToken}`)
  await expect(page.getByRole('heading', { name: 'Quiet snacks' })).toBeVisible()
  await expect(slots(page)).toHaveCount(8)
})

/** Report asks once before it sends. */
async function report(page: Page) {
  await page.getByRole('button', { name: 'Report this bracket' }).click()
  await page.getByRole('dialog', { name: 'Report this bracket?' }).getByRole('button', { name: 'Report', exact: true }).click()
}

test('the Report button asks, and then sends a report, once', async ({ page, request }) => {
  await open(page, '/browse')
  await page.getByRole('link', { name: /Best Breakfast Foods/ }).click()
  const button = page.getByRole('button', { name: /^Report/ })
  await expect(button).toHaveText('Report')
  const sent: (string | null)[] = []
  page.on('request', r => { if (r.method() === 'POST') sent.push(`${new URL(r.url()).pathname} ${r.postData()}`) })
  const [answer] = await Promise.all([page.waitForResponse(r => r.url().endsWith('/report')), report(page)])
  expect(await answer.json()).toMatchObject({ ok: true })
  await expect(button).toHaveText('Reported')
  await button.click()
  const path = `/api/brackets/${BREAKFAST}/report`
  expect(sent).toEqual([`${path} {"reason":"other"}`])
  // The site has it: the same network is told so.
  expect(await (await request.post(path, { data: { reason: 'other' }, maxRedirects: 0 })).json()).toEqual({ ok: true, duplicate: true })
})

test('a report that was refused says so, and can be sent again', async ({ page }) => {
  await open(page, '/b/quiet-tk_1')
  const path = '/api/brackets/QuietSnacks1/report'
  let sent = 0
  await page.route(`**${path}`, route => sent++ ? route.fallback() : route.fulfill({ status: 429, json: { error: 'Too many requests' } }))
  const button = page.getByRole('button', { name: /^Report/ }), sorry = page.getByText(/didn.t send/)
  await report(page)
  await expect(sorry).toBeVisible()
  await expect(button).toHaveText('Report')
  expectRefusal(429, path)

  await report(page)
  await expect(button).toHaveText('Reported')
  await expect(sorry).toHaveCount(0)
  await button.click()
  expect(sent).toBe(2)
})

// ── What a page says about itself ─────────────────────────────────────────────

test('a bracket names its own address and tells other sites what it is', async ({ page, request }) => {
  await open(page, '/browse')
  const url = 'https://rankworld.net/b/quiet-snacks-quiet-tk_1'
  const title = 'Quiet snacks — Rankworld', line = 'Movies bracket tournament. Can you pick the winner?'
  const image = { '': 'https://rankworld.net/og.png', ':width': '1200', ':height': '630', ':alt': 'Rankworld: rank anything, settle everything' }
  const images = (name: string) => Object.entries(image).map(([part, value]) => [`${name}:image${part}`, value])
  const tags = [
    ['canonical', url], ['title', title],
    ['description', 'Movies bracket with 8 teams. Play along and see how your picks compare.'],
    ['og:title', title], ['og:description', line], ['og:url', url], ['og:site_name', 'Rankworld'], ['og:type', 'website'], ...images('og'),
    ['twitter:card', 'summary_large_image'], ['twitter:title', title], ['twitter:description', line], ...images('twitter'),
  ].sort()
  // In the order the items are ranked, not the order of the matchups.
  const items = ['Chips & "dip" </script>', 'Toy Story (1995)', 'The Lion King (1994)', 'WALL-E (2008)', 'Up (2009)',
    'Finding Nemo (2003)', 'Snow White (1937)', 'Spider-Man: Into the Spider-Verse (2018)']
  const list = {
    '@context': 'https://schema.org', '@type': 'ItemList', name: 'Quiet snacks', url, numberOfItems: 8,
    itemListElement: items.map((name, i) => ({ '@type': 'ListItem', position: i + 1, name })),
  }
  // The same from every form of its address, once each, in the <head> of the first HTML: who reads these runs no scripts.
  for (const address of ['quiet-snacks-quiet-tk_1', 'an-older-title-quiet-tk_1', 'quiet-tk_1', 'QuietSnacks1']) {
    const html = await (await read(request, `/b/${address}`)).text()
    const { found, data } = await page.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html'), { head } = doc
      const data = [...doc.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent!)
      return { data, found: [
        ...[...head.querySelectorAll('link[rel=canonical]')].map(l => ['canonical', l.getAttribute('href')]),
        ...[...head.querySelectorAll('title')].map(t => ['title', t.textContent]),
        ...[...head.querySelectorAll('meta[name=description], meta[property^="og:"], meta[name^="twitter:"]')]
          .map(m => [m.getAttribute('property') ?? m.getAttribute('name'), m.getAttribute('content')]),
      ] }
    }, html)
    expect(found.sort(), address).toEqual(tags)
    expect(data.map(d => JSON.parse(d) as unknown), address).toEqual([list])
  }
})

test('every kind of page, API answers and 404s carry the site’s security headers', async ({ request, baseURL }) => {
  const usual = {
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'x-xss-protection': '0',
    'cross-origin-opener-policy': 'same-origin',
    'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
    'content-security-policy': [
      "default-src 'self'", "script-src 'self' 'unsafe-inline' challenges.cloudflare.com static.cloudflareinsights.com/beacon.min.js/", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:", "font-src 'self'", "connect-src 'self' challenges.cloudflare.com", 'frame-src challenges.cloudflare.com',
      "object-src 'none'", "base-uri 'self'", "form-action 'self'",
    ].join('; '),
  }
  for (const [path, status] of [
    ['/', 200], ['/browse', 200], ['/create', 200], ['/b/quiet-tk_1', 200], ['/api/brackets', 200], ['/api/brackets/QuietSnacks1', 200],
    ['/nothing-here', 404], ['/b/nothing-here', 404], ['/api/brackets/nothing-here', 404],
  ] as const) {
    const answer = await read(request, path)
    expect(answer.status(), path).toBe(status)
    expect(answer.headers(), path).toMatchObject(usual)
  }
  // A redirect shows no page, so it may leave them out, but not say something else.
  const moved = await read(request, '/browse/')
  expect(moved.status()).toBe(308)
  expect(new URL(moved.headers().location, baseURL).href).toBe(`${baseURL}/browse`)
  expect({ ...moved.headers(), ...usual }).toMatchObject(moved.headers())
})

// ── Sharing ───────────────────────────────────────────────────────────────────

type Told = { sheet: object[]; copied: string[] }
/** Puts notebooks in place of the browser's share sheet and clipboard, so nothing on this computer is touched. */
async function useNotebooks(page: Page, sheet: 'opens' | 'stays open' | 'is closed' | 'fails' | 'missing', clipboard: 'works' | 'fails once' = 'works') {
  await page.addInitScript(({ sheet, clipboard }) => {
    const told: Told = { sheet: [], copied: [] }
    let open = false
    const share = async (what: object) => {
      told.sheet.push(what)
      if (open) throw new DOMException('one is open', 'InvalidStateError')
      if (sheet === 'stays open') {
        open = true
        await new Promise(done => addEventListener('close-sheet', done, { once: true }))
        open = false
      }
      if (sheet === 'is closed' || sheet === 'fails') throw new DOMException('no', sheet === 'is closed' ? 'AbortError' : 'NotAllowedError')
    }
    let broken = clipboard === 'fails once'
    const writeText = async (text: string) => {
      if (broken) { broken = false; throw new Error('no') }
      told.copied.push(text)
    }
    Object.defineProperty(navigator, 'share', { value: sheet === 'missing' ? undefined : share })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText } })
    Object.assign(window, { told })
  }, { sheet, clipboard })
}
const told = (page: Page) => page.evaluate(() => (window as unknown as { told: Told }).told)
const shareButton = (page: Page) => page.getByRole('button', { name: /^(Share this bracket|Copied)$/ })
const MOVIE_TITLE = 'Best Animated Movies of All Time'

test('Share copies the address where there is no share sheet, and the result with it', async ({ page }) => {
  await page.clock.install()
  await useNotebooks(page, 'missing')
  await open(page, `/b/${MOVIES}`)
  await shareButton(page).click()
  await expect(shareButton(page)).toHaveText(/Copied/)
  await expect(page.getByText('Link copied')).toHaveCount(1)
  expect(await told(page)).toEqual({ sheet: [], copied: [page.url()] })
  await page.clock.fastForward(5000)
  await expect(shareButton(page)).toHaveText(/Share/)

  await pickMost(page, MOVIES, 0)
  await page.getByRole('button', { name: 'Share result' }).click()
  await expect(page.getByText('Result copied')).toHaveCount(1)
  await expect(shareButton(page)).toHaveText(/Share/)
  expect(await told(page)).toEqual({
    sheet: [], copied: [`“${MOVIE_TITLE}” champion: Spirited Away (2001). Who would you pick? ${page.url()}`],
  })
})

test('Share opens a phone’s share sheet; a computer still copies', async ({ page, isMobile }) => {
  await useNotebooks(page, 'opens')
  await pickMost(page, MOVIES, 0)
  const title = `${MOVIE_TITLE} — Rankworld`, url = page.url()
  const text = `“${MOVIE_TITLE}” champion: Spirited Away (2001). Who would you pick?`
  await shareButton(page).click()
  await expect.poll(async () => (await told(page))[isMobile ? 'sheet' : 'copied'].length).toBe(1)
  await page.getByRole('button', { name: 'Share result' }).click()
  const expected = isMobile ? { sheet: [{ title, url }, { title, url, text }], copied: [] } : { sheet: [], copied: [url, `${text} ${url}`] }
  await expect.poll(() => told(page)).toEqual(expected)
  await expect(page.getByText(/^(Link|Result) copied$/)).toHaveCount(isMobile ? 0 : 1)
})

test('closing the share sheet copies nothing; if sharing or copying can’t work, it says so', async ({ page, isMobile }) => {
  await useNotebooks(page, 'is closed')
  await open(page, `/b/${MOVIES}`)
  await shareButton(page).click()
  if (isMobile) {
    await expect.poll(async () => (await told(page)).sheet.length).toBe(1)
    await expect(shareButton(page)).toHaveText(/Share/)
    expect((await told(page)).copied).toEqual([])
  }

  const other = await page.context().newPage()
  await useNotebooks(other, 'fails')
  await open(other, `/b/${MOVIES}`)
  await shareButton(other).click()
  await expect(shareButton(other)).toHaveText(/Copied/)
  expect((await told(other)).copied).toEqual([other.url()])
  await other.close()

  const none = await page.context().newPage()
  await useNotebooks(none, 'missing', 'fails once')
  await open(none, `/b/${MOVIES}`)
  await shareButton(none).click()
  await expect(none.getByText('Copy failed')).toBeVisible()
  await expect(shareButton(none)).toHaveText(/Share/)
  await shareButton(none).click()
  await expect(shareButton(none)).toHaveText(/Copied/)
  await expect(none.getByText('Copy failed')).toHaveCount(0)
  await none.close()
})

test('a second tap while the share sheet is open does nothing', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a computer copies, without a sheet')
  await useNotebooks(page, 'stays open')
  await open(page, `/b/${MOVIES}`)
  const sheet = [{ title: `${MOVIE_TITLE} — Rankworld`, url: page.url() }]
  await shareButton(page).click()
  await shareButton(page).click()
  await turns(page)
  expect(await told(page)).toEqual({ sheet, copied: [] })
  await expect(shareButton(page)).toHaveText(/Share/)
  // Closed, it can be opened again.
  await page.evaluate(() => dispatchEvent(new Event('close-sheet')))
  await turns(page)
  await shareButton(page).click()
  await expect.poll(() => told(page)).toEqual({ sheet: [...sheet, ...sheet], copied: [] })
})

// ── What only a browser can show ──────────────────────────────────────────────

test('a slow save’s answer doesn’t replace a newer pick, after Back and Forward', async ({ page }) => {
  await open(page, '/browse')
  await page.getByRole('link', { name: /Best Animated Movies/ }).click()
  await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 6) // starts the visit

  const slow = await holdNext(page, 'PUT')
  await slot(page, 'Up (2009)').click()
  await slow.atSite
  await page.goBack()
  await expect(page).toHaveURL(/\/browse$/)
  await page.goForward()
  await expect(slot(page, 'WALL-E (2008)')).toHaveCount(0) // the site had it already
  await expect(slots(page)).toHaveCount(4)
  await pick(page, 'Finding Nemo (2003)', 'The Lion King (1994)', 4)
  await expect(slot(page, 'Finding Nemo (2003)')).toBeVisible()

  await slow.letGo()
  await expect(slots(page)).toHaveCount(4)
  for (const item of ['Toy Story (1995)', 'Finding Nemo (2003)']) await expect(slot(page, item)).toBeVisible()
  await expect(slot(page, 'The Lion King (1994)')).toHaveCount(0)
  await expect(slot(page, 'WALL-E (2008)')).toHaveCount(0)
})

/** Picks the other finalist behind the page's back, then has the page fetch its bracket again, without loading anew. */
async function changeChampion(page: Page, id: string) {
  await page.evaluate(async id => {
    const { bracket } = await (await fetch(`/api/brackets/${id}`)).json() as { bracket: { data: BracketData } }
    const winner = bracket.data.finals.bottom
    await fetch(`/api/brackets/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side: 'finals', round: 0, matchIdx: 0, winner }),
    })
    // How the framework does this. Change it when the page moves.
    ;(window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh()
  }, id)
}

for (const by of ['pointer', 'keyboard']) {
  test(`the last pick, by ${by}, brings up the champion and moves focus there`, async ({ page }) => {
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 }) // so the panel starts off screen
    await pickMost(page, BREAKFAST, 1)
    const last = slot(page, 'Pancakes'), result = page.getByRole('button', { name: 'Share result' })
    await expect(slots(page)).toHaveCount(2)
    // Just under the bars at the top, where it can be seen: a key on a hidden entry only shows it.
    await last.evaluate(el => { el.style.scrollMarginTop = '120px'; el.scrollIntoView({ block: 'start' }) })
    if (by === 'pointer') await last.click()
    else await last.press('Enter')
    await expect(champion(page, 'Pancakes')).toBeInViewport()
    await expect(result).toBeFocused()
    // Only once: a later change, here another tab's, leaves focus where the visitor has moved it.
    const more = page.getByRole('link', { name: 'More brackets' })
    await more.focus()
    await changeChampion(page, BREAKFAST)
    await expect(champion(page, 'Bacon and Eggs')).toBeVisible()
    await turns(page)
    await expect(more).toBeFocused()
    // Opening a decided bracket leaves focus alone.
    await open(page)
    await expect(result).toBeVisible()
    await expect(result).not.toBeFocused()
  })
}

test('a keyboard pick keeps its place when Forward brings news from another tab', async ({ page, context }) => {
  await open(page, '/browse')
  await page.getByRole('link', { name: /Best Animated Movies/ }).click()
  await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 6)
  const address = page.url()
  await page.goBack()
  await expect(page).toHaveURL(/\/browse$/)
  const tab = await context.newPage()
  await open(tab, address)
  await pick(tab, 'Finding Nemo (2003)', 'The Lion King (1994)', 6)
  await tab.close()

  const news = await holdNext(page, 'GET')
  await page.goForward()
  const pressed = page.getByRole('button', { name: /^Pick Spirited Away \(2001\)/ })
  await pressed.focus()
  const save = await holdNext(page, 'PUT')
  await page.keyboard.press('Enter')
  await save.atSite
  await expect(pressed).toBeFocused()
  // The other tab's pick appears while this one is still being saved.
  await news.letGo()
  await expect(slot(page, 'The Lion King (1994)')).toHaveCount(0)
  await expect(pressed).toBeFocused()
  // Saved: focus goes on to the next matchup.
  await save.letGo()
  await expect(slot(page, 'WALL-E (2008)')).toBeFocused()
  await expect(slots(page)).toHaveCount(4)
})

test('More brackets, then Back, still shows the champion', async ({ page, context }) => {
  // Without the block set up in `watch`, which also turns off the browser's memory of pages. Its name lookup still finds only this site.
  await context.unrouteAll()
  await pickMost(page, MOVIES, 1)
  await pick(page, 'Toy Story (1995)', 'Spirited Away (2001)', 0)
  await expect(champion(page, 'Toy Story (1995)')).toBeVisible()
  await page.getByRole('link', { name: 'More brackets' }).click()
  await expect(page).toHaveURL(/\/browse$/)
  await expect(page.getByRole('link', { name: /Best Animated Movies/ })).toBeVisible()
  await page.goBack()
  await expect(champion(page, 'Toy Story (1995)')).toBeVisible()
  await expect(slots(page)).toHaveCount(0)
})

test('a slow save says so in its slot until it is refused or saved', async ({ page }) => {
  await open(page, `/b/${MOVIES}`)
  await pick(page, 'Toy Story (1995)', 'Snow White (1937)', 6)
  const chosen = page.getByRole('button', { name: /^Pick Up \(2009\)/ }), signs = bracket(page).getByText(/Saving/)
  const refused = await holdNext(page, 'PUT', 500)
  await chosen.click()
  await expect(chosen).toContainText('Saving')
  await expect(chosen).toHaveAttribute('aria-busy', 'true')
  await expect(signs).toHaveCount(1)
  await refused.letGo()
  await expect(page.getByText(/That pick didn.t save/)).toBeVisible()
  await expect(signs).toHaveCount(0)
  await expect(slots(page)).toHaveCount(6)
  expectRefusal(500, `/api/brackets/${MOVIES}`)

  const saved = await holdNext(page, 'PUT')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(chosen).toContainText('Saving')
  await saved.letGo()
  await expect(slot(page, 'WALL-E (2008)')).toHaveCount(0)
  await expect(signs).toHaveCount(0)
  await expect(page.getByText(/That pick didn.t save/)).toHaveCount(0)
})

test('a quick save shows no sign of saving', async ({ page }) => {
  await page.clock.install()
  await open(page, `/b/${MOVIES}`)
  await bracket(page).evaluate(el => {
    new MutationObserver(() => { if (/Saving/.test(el.textContent!) || el.querySelector('[aria-busy]')) document.title = 'It said so' })
      .observe(el, { subtree: true, childList: true, attributes: true, characterData: true })
  })
  // The page's clock is moved by hand: the answer comes after a tenth of a second, however busy the computer is.
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
  const quick = await holdNext(page, 'PUT')
  await slot(page, 'Up (2009)').click()
  await quick.atSite
  await page.clock.runFor(100)
  await quick.letGo()
  await expect(slot(page, 'WALL-E (2008)')).toHaveCount(0)
  await page.clock.runFor(5000)
  await expect(page).not.toHaveTitle('It said so')
})

/** Fills in the create page up to its last step, typing `items` in order. */
async function fillIn(page: Page, title: string, category: string, items: string[]) {
  await expect(page.getByRole('heading', { name: 'New bracket' })).toBeVisible()
  await page.getByPlaceholder(/Best hip-hop albums/).fill(title)
  const next = page.getByRole('button', { name: /Continue to Add Items/ })
  await expect(next).toBeEnabled() // the page has taken in the title, so it hears clicks too
  await page.getByRole('button', { name: new RegExp(`^${items.length} ?[A-Z]`) }).click()
  await page.getByRole('button', { name: category, exact: true }).click()
  await next.click()

  const boxes = page.getByPlaceholder(/^Item \d+$/), review = page.getByRole('button', { name: /Review bracket/ })
  await expect(boxes).toHaveCount(items.length)
  for (const [i, item] of items.entries()) {
    await expect(review).toBeDisabled()
    await boxes.nth(i).fill(item)
  }
  await review.click()
  await expect(page.getByRole('heading', { name: 'Review & create' })).toBeVisible()
  for (const words of [title, category, `${items.length} items`, ...items]) await expect(page.getByText(words, { exact: true })).toBeVisible()
}

test('fill in a new bracket up to the last step', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: /create/i }).first().click()
  await fillIn(page, 'Best snacks', 'Food', ITEMS)
  // It stops here: creating waits for the human check, which these tests leave alone.
  await expect(page.getByRole('button', { name: /Create bracket/ })).toBeDisabled()
})

/** Opens the create page's own code, with the stand-in for the human check (see create-form.ts). */
async function openForm(page: Page) {
  const body = await createForm()
  await page.context().route('**/create-form', route => route.fulfill({ contentType: 'text/html', body }))
  await open(page, '/create-form')
}

/** Presses Create and returns what the page sent. */
async function press(page: Page) {
  const [sent] = await Promise.all([
    page.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname === '/api/brackets'),
    page.getByRole('button', { name: /Create bracket/ }).click(),
  ])
  return sent.postDataJSON() as unknown
}

/** The new bracket's own page opens, and the site has every item where it was typed. */
async function expectSaved(page: Page, request: APIRequestContext, title: string, category: string, items: string[]) {
  await expect(page).toHaveURL(new RegExp(`/b/${title.toLowerCase().replaceAll(' ', '-')}-[^/]{10}$`))
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  const saved = (await (await read(request, `/api/brackets/${page.url().slice(-10)}`)).json() as { bracket: { data: BracketData } }).bracket.data
  expect(saved).toMatchObject({ title, category, size: items.length })
  expect([...saved.left[0], ...saved.right[0]].flatMap(m => [m.top!.name, m.bottom!.name])).toEqual(items)
}

test('what is typed on the create page is what gets sent and saved', async ({ page, request }) => {
  const items = [...ITEMS, ...ITEMS.map(i => `${i} & “dip”`)]
  await openForm(page)
  await fillIn(page, 'Best bar snacks', 'Sports', items)
  // The human check's answer goes along, or the site would refuse the bracket.
  expect(await press(page)).toEqual({ title: 'Best bar snacks', category: 'Sports', size: 16, items, turnstileToken: ANSWER })
  await expectSaved(page, request, 'Best bar snacks', 'Sports', items)
})

test('a bracket the site refuses says why, keeps what was typed, and can be fixed', async ({ page, request }) => {
  const long = 'x'.repeat(81), items = [...ITEMS.slice(0, 7), long]
  await openForm(page)
  await fillIn(page, 'Best odd snacks', 'Food', items)
  await press(page)
  await expect(page.getByText(/Each item must be 1–80 characters/)).toBeVisible()
  await expect(page).toHaveURL(/\/create-form$/)
  await expect(page.getByText(long, { exact: true })).toBeVisible()
  expectRefusal(400, '/api/brackets')

  await page.getByRole('button', { name: /Back/ }).click()
  await page.getByPlaceholder('Item 8').fill('Grapes')
  await page.getByRole('button', { name: /Review bracket/ }).click()
  await press(page)
  await expectSaved(page, request, 'Best odd snacks', 'Food', ITEMS)
})
