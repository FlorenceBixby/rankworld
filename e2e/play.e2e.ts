// Everything is found the way a visitor finds it, by role and visible words, so a change of layout
// or framework doesn't break these flows but a change in what the site does will.
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test'
import type { BracketData } from '../src/lib/types'
import { createForm } from './create-form'

const ITEMS = ['Pretzels', 'Popcorn', 'Nachos', 'Olives', 'Peanuts', 'Crackers', 'Hummus', 'Grapes']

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

test('every form of a bracket’s address opens it, and an unknown one is a 404', async ({ request }) => {
  const { id, shareToken } = await create(request, 'Best dips')
  for (const address of [`best-dips-${shareToken}`, `an-older-title-${shareToken}`, shareToken, id]) {
    const page = await read(request, `/b/${address}`)
    expect(page.status(), address).toBe(200)
    expect(await page.text(), address).toContain('Best dips')
  }
  expect((await read(request, '/b/nothing-here')).status()).toBe(404)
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

for (const size of [8, 16]) {
  test(`what is typed on the create page is what gets saved (${size} items)`, async ({ page, context, request }) => {
    const body = await createForm()
    await context.route('**/create-form', route => route.fulfill({ contentType: 'text/html', body }))
    const items = [...ITEMS, ...ITEMS.map(i => `${i} & “dip”`)].slice(0, size)
    await open(page, '/create-form')
    await fillIn(page, 'Best bar snacks', 'Sports', items)
    await page.getByRole('button', { name: /Create bracket/ }).click()

    // The new bracket's own page opens, with every item where it was typed.
    await expect(page).toHaveURL(/\/b\/best-bar-snacks-[^/]{10}$/)
    await expect(page.getByRole('heading', { name: 'Best bar snacks' })).toBeVisible()
    const saved = (await (await read(request, `/api/brackets/${page.url().slice(-10)}`)).json() as { bracket: { data: BracketData } }).bracket.data
    expect(saved).toMatchObject({ title: 'Best bar snacks', category: 'Sports', size })
    expect([...saved.left[0], ...saved.right[0]].flatMap(m => [m.top!.name, m.bottom!.name])).toEqual(items)
  })
}
