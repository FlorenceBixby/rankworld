// Everything is found the way a visitor finds it, by role and visible words, so a change of layout
// or framework doesn't break these flows but a change in what the site does will.
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test'
import type { BracketData } from '../src/lib/types'
import { ANSWER, createForm } from './create-form'

const ITEMS = ['Pretzels', 'Popcorn', 'Nachos', 'Olives', 'Peanuts', 'Crackers', 'Hummus', 'Grapes']

const BREAKFAST = 'GDTXcw2gF6DQ' // Best Breakfast Foods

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
  await slot(page, item).click()
  await expect(slot(page, over)).toHaveCount(0)
  await expect(slots(page)).toHaveCount(open)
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

test('the Report button sends a report, once', async ({ page, request }) => {
  await open(page, '/browse')
  await page.getByRole('link', { name: /Best Breakfast Foods/ }).click()
  const button = page.getByRole('button', { name: /^Report/ })
  await expect(button).toHaveText('Report')
  const sent: (string | null)[] = []
  page.on('request', r => { if (r.method() === 'POST') sent.push(`${new URL(r.url()).pathname} ${r.postData()}`) })
  const [answer] = await Promise.all([page.waitForResponse(r => r.url().endsWith('/report')), button.click()])
  expect(await answer.json()).toMatchObject({ ok: true })
  await expect(button).toHaveText('Reported')
  await button.click()
  const path = `/api/brackets/${BREAKFAST}/report`
  expect(sent).toEqual([`${path} {"reason":"other"}`])
  // The site has it: the same network is told so.
  expect(await (await request.post(path, { data: { reason: 'other' }, maxRedirects: 0 })).json()).toEqual({ ok: true, duplicate: true })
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
  // The refusal is the only trouble so far, and an expected one.
  expect(trouble.filter(t => !/^400 \/api\/brackets$|^console: .*status of 400/.test(t))).toEqual([])
  expect(trouble).toContain('400 /api/brackets')
  trouble = []

  await page.getByRole('button', { name: /Back/ }).click()
  await page.getByPlaceholder('Item 8').fill('Grapes')
  await page.getByRole('button', { name: /Review bracket/ }).click()
  await press(page)
  await expectSaved(page, request, 'Best odd snacks', 'Food', ITEMS)
})
