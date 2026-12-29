import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { compare, cookie_shape, middle, outside_repo, page_details, PATHS, record } from '../../scripts/baseline.mjs'

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/>
<title>Salt &amp; Vinegar — Rankworld</title><meta name="description" content="Pick &quot;one&quot; &gt; none"/>
<meta name="x-deploy-sha" content="abc"/><link rel="canonical" href="https://rankworld.net/b/x"/><link rel="icon" href="/i.png"/>
<meta property="og:title" content="Salt"/><meta property="og:image" content="/og.png"/><meta name="twitter:card" content="summary"/></head>
<body><h1 class="a">Salt &amp; <em>Vinegar</em></h1><svg><title>Arrow</title></svg>
<script type="application/ld+json">{"@type":"ItemList","name":"a \\u003c b"}</script><script>var x = "<title>no</title>"</script></body></html>`

const servers: Server[] = []
afterEach(() => { vi.unstubAllGlobals(); for (const s of servers.splice(0)) { s.closeAllConnections(); s.close() } })

async function site(answer: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer(answer)
  servers.push(server)
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
const page_site = (html = PAGE, headers: Record<string, string | string[]> = {}, status = 200) =>
  site((_req, res) => { res.writeHead(status, { 'Content-Type': 'text/html', ...headers }).end(html) })
const read = (url: string, paths = ['/']) => record(url, { pause: 0, paths })
const fields = (r: ReturnType<typeof compare>) => r.differences.map(d => d.field)

describe('page_details', () => {
  it('reads what search engines and link previews read', () => {
    expect(page_details(PAGE.replace('<script>var x = "<title>no</title>"</script>', ''))).toEqual({
      lang: 'en',
      title: ['Salt & Vinegar — Rankworld'],
      meta: {
        charset: ['utf-8'], description: ['Pick "one" > none'],
        'og:title': ['Salt'], 'og:image': ['/og.png'], 'twitter:card': ['summary'],
      },
      canonical: ['https://rankworld.net/b/x'],
      alternate: [],
      jsonld: [{ '@type': 'ItemList', name: 'a < b' }],
      h1: ['Salt & Vinegar'],
    })
  })

  it('finds details sent after <body>, attributes in any order, and single quotes', () => {
    const d = page_details(`<html><body><p>x</p><title>Late</title><meta content='noindex' name='robots'><link href="/c" rel="canonical"></body></html>`)
    expect([d.title, d.meta.robots, d.canonical]).toEqual([['Late'], ['noindex'], ['/c']])
  })

  it('reads values without quotes', () => {
    const d = page_details('<html lang=en><meta name=robots content=noindex><link rel=canonical href=https://a.test/b?c=1></html>')
    expect([d.lang, d.meta.robots, d.canonical]).toEqual(['en', ['noindex'], ['https://a.test/b?c=1']])
  })

  it('copes with an empty page and broken JSON-LD', () => {
    expect(page_details('')).toMatchObject({ title: [], canonical: [], meta: {}, jsonld: [], h1: [] })
    expect(page_details('<script type="application/ld+json">{oops</script>').jsonld).toEqual(['not valid JSON'])
  })
})

describe('cookie_shape', () => {
  it('keeps the name and settings, never the value or the end date', () => {
    expect(cookie_shape('rw_session=s3cret=; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=Tue, 30 Mar 2027 01:02:03 GMT'))
      .toBe('rw_session; Expires; HttpOnly; Path=/; SameSite=Lax; Secure')
  })
})

describe('record', () => {
  it('sends only GET requests, one at a time, in order', async () => {
    const seen: string[] = []
    let open = 0, most = 0
    const url = await site((req, res) => {
      seen.push(`${req.method} ${req.url}`)
      most = Math.max(most, ++open)
      setTimeout(() => { open--; res.end('ok') }, 5)
    })
    await record(url, { pause: 0 })
    expect(seen).toEqual(PATHS.map(p => `GET ${p}`))
    expect(most).toBe(1)
  })

  it('writes down redirects without following them, the same for a short and a full address on one site', async () => {
    const url = await site((req, res) => {
      const host = `http://${req.headers.host}`
      const to = { '/a': '/x?y=1', '/b': `${host}/x?y=1`, '/c': 'https://rankworld.net/x' }[req.url!]!
      res.writeHead(301, { Location: to }).end()
    })
    const { answers } = await read(url, ['/a', '/b', '/c'])
    expect(Object.values(answers).map((a: any) => [a.status, a.redirect]))
      .toEqual([[301, '/x?y=1'], [301, '/x?y=1'], [301, 'https://rankworld.net/x']])
  })

  it('notes an address that gives no answer', async () => {
    const url = await site((_req, res) => { res.destroy() })
    const { answers } = await read(url)
    expect(answers['/']).toHaveProperty('no_answer')
  })

  it('leaves /api/session out, and asks for it only on a local build or preview', async () => {
    expect(PATHS).not.toContain('/api/session')
    const url = await site((_req, res) => { res.setHeader('Set-Cookie', ['rw_session=abc; Path=/', 'b=1']); res.end('{}') })
    const { answers } = await record(url, { pause: 0, paths: [], session: true })
    expect(answers['/api/session']).toMatchObject({ cookies: ['b', 'rw_session; Path=/'] })
    // From here on nothing leaves this computer: a stand-in answers
    const asked: string[] = []
    vi.stubGlobal('fetch', async (to: string) => { asked.push(to); return new Response('{}') })
    const allowed = ['http://localhost:8788', 'http://127.0.0.1:8788', 'https://preview.rankworld.pages.dev']
    for (const host of allowed) await record(host, { pause: 0, paths: [], session: true })
    expect(asked).toEqual(allowed.map(host => `${host}/api/session`))
    for (const other of ['https://rankworld.net', 'https://rankworld.net.', 'https://RANKWORLD.net', 'https://test.rankworld.net', 'https://rankworld.pages.dev',
      'https://0a1b2c3d.rankworld.pages.dev', 'https://preview.rankworld.pages.dev.', 'https://preview.rankworld.pages.dev.a.test', 'http://localhost.a.test', 'https://localhost@rankworld.net'])
      await expect(record(other, { pause: 0, paths: [], others: [], session: true }), other).rejects.toThrow('only works on')
    expect(asked).toHaveLength(allowed.length)
  })
})

describe('compare', () => {
  it('finds nothing when a site is compared with itself, though dates, builds and versions change', async () => {
    let n = 0
    const url = await site((_req, res) => {
      n++
      res.writeHead(200, { 'Content-Type': 'text/html', 'CF-Ray': `r${n}`, Age: `${n}`, ETag: `"${n}"`, 'Set-Cookie': `s=${n}; Expires=${new Date(n * 1e9).toUTCString()}` })
        .end(PAGE.replace('content="abc"', `content="v${n}"`))
    })
    const [a, b] = [await read(url, ['/', '/x']), await read(url, ['/', '/x'])]
    expect(compare(a, b)).toEqual({ same: true, compared: 2, skipped: [], unanswered: [], differences: [] })
    expect(a.versions).toEqual(['v1', 'v2'])
  })

  const change = (from: string, to: string) => () => page_site(PAGE.replace(from, to))
  it.each<[string, () => Promise<string>, string[]]>([
    ['status', () => page_site(PAGE, {}, 404), ['status']],
    ['title', change('<title>Salt', '<title>Sugar'), ['page.title.0']],
    ['description', change('Pick', 'Choose'), ['page.meta.description.0']],
    ['canonical link', change('net/b/x', 'net/b/y'), ['page.canonical.0']],
    ['share tag', change('<meta name="twitter:card" content="summary"/>', ''), ['page.meta.twitter:card.0']],
    ['JSON-LD', change('"ItemList"', '"Thing"'), ['page.jsonld.0.@type']],
    ['robots tag', change('</head>', '<meta name="robots" content="noindex"></head>'), ['page.meta.robots.0']],
    ['robots tag for one search engine', change('</head>', '<meta name="googlebot" content="noindex"></head>'), ['page.meta.googlebot.0']],
    ['robots tag without quotes', change('</head>', '<meta name=robots content=noindex></head>'), ['page.meta.robots.0']],
    ['viewport', change('</head>', '<meta name="viewport" content="width=1280"></head>'), ['page.meta.viewport.0']],
    ['charset', change('utf-8', 'latin1'), ['page.meta.charset.0']],
    ['other-language link', change('</head>', '<link rel="alternate" hreflang="es" href="/es"></head>'), ['page.alternate.0']],
    ['Link header', () => page_site(PAGE, { Link: '</b/y>; rel="canonical"' }), ['headers.link']],
    ['heading', change('Vinegar</em>', 'Pepper</em>'), ['page.h1.0']],
    ['version tag', change('<meta name="x-deploy-sha" content="abc"/>', ''), ['page.version_tag']],
    ['new header', () => page_site(PAGE, { 'X-Robots-Tag': 'noindex' }), ['headers.x-robots-tag']],
    ['cookie', () => page_site(PAGE, { 'Set-Cookie': 'a=1' }), ['cookies.0']],
    ['kind of answer', () => page_site('{}', { 'Content-Type': 'application/json' }), expect.arrayContaining(['headers.content-type', 'body', 'page.title.0'])],
  ])('finds a different %s', async (_label, other, expected) => {
    expect(fields(compare(await read(await page_site()), await read(await other())))).toEqual(expected)
  })

  it('finds different content in a file, and can leave a header out', async () => {
    const file = (body: string, by: string) => site((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain', 'X-By': by }).end(body) })
    const [a, b] = [await read(await file('one', '1')), await read(await file('two', '2'))]
    expect(fields(compare(a, b))).toEqual(['headers.x-by', 'body'])
    expect(fields(compare(a, b, { ignore_headers: ['X-By'] }))).toEqual(['body'])
  })

  it("leaves Cloudflare's early hints out of the Link header, and keeps the rest", async () => {
    const hint = '</a.css>; rel=preload; as="style"'
    const link = async (value: string) => read(await page_site(PAGE, { Link: value }))
    expect(compare(await link(hint), await read(await page_site())).same).toBe(true)
    expect((await link(`${hint}, </b/y>; rel="canonical"`)).answers['/'].headers.link).toBe('</b/y>; rel="canonical"')
  })

  it('never counts an address without an answer as the same', () => {
    const www = 'https://www.rankworld.net/', http = 'http://www.rankworld.net/'
    const down = { no_answer: 'ENOTFOUND' }
    const one = { site: 'https://rankworld.net', answers: { '/': { status: 200 }, [www]: down, [http]: down } }
    expect(compare(one, one)).toEqual({ same: false, compared: 1, skipped: [], differences: [],
      unanswered: [{ address: www, why: 'ENOTFOUND', accepted: false }, { address: http, why: 'ENOTFOUND', accepted: false }] })
    expect(compare(one, one, { accept_unanswered: [www] }).same).toBe(false)
    expect(compare(one, one, { accept_unanswered: ['rankworld.net', '/'] }).same).toBe(false)
    expect(compare(one, one, { accept_unanswered: [www, http] }).same).toBe(true)
    expect(compare(one, one, { accept_unanswered: ['www.rankworld.net'] })).toMatchObject({ same: true, compared: 1 })
    // An answer on one side only is a difference, accepted or not
    const up = { ...one, answers: { ...one.answers, [www]: { status: 301 } } }
    const r = compare(one, up, { accept_unanswered: ['www.rankworld.net'] })
    expect([r.same, r.compared, fields(r)]).toEqual([false, 1, ['no_answer', 'status']])
  })

  it('never matches a record made with no network, whatever is accepted', () => {
    const answers = { '/': { no_answer: 'ENOTFOUND' }, 'https://www.rankworld.net/': { no_answer: 'ENOTFOUND' } }
    const off = { site: 'https://rankworld.net', answers }
    const on = { ...off, answers: { '/': { status: 200 }, 'https://www.rankworld.net/': { status: 301 } } }
    for (const other of [off, on]) for (const accept_unanswered of [[], Object.keys(answers)]) {
      expect(compare(off, other, { accept_unanswered })).toMatchObject({ same: false, compared: 0 })
      expect(compare(other, off, { accept_unanswered })).toMatchObject({ same: false, compared: 0 })
    }
  })

  it('counts a missing address and an empty record as differences', () => {
    const one = { site: 'https://a.test', answers: { '/': { status: 200 } } }
    const two = { site: 'https://a.test', answers: { '/': { status: 200 }, '/x': { status: 200 } } }
    const none = { site: 'https://a.test', answers: {} }
    expect(fields(compare(one, two))).toEqual(['address'])
    expect(fields(compare(two, one))).toEqual(['address'])
    expect(fields(compare(none, none))).toEqual(['address'])
  })

  it("says which of rankworld.net's other names another site doesn't have", () => {
    const live = { site: 'https://rankworld.net', answers: { '/': { status: 200 }, 'http://rankworld.net/': { status: 301 } } }
    const test = { site: 'https://new.test', answers: { '/': { status: 200 } } }
    expect(compare(live, test)).toEqual({ same: true, compared: 1, skipped: ['http://rankworld.net/'], unanswered: [], differences: [] })
    expect(fields(compare(live, { ...test, site: live.site }))).toEqual(['address'])
  })
})

it('refuses to write inside the repo', () => {
  const root = path.resolve(__dirname, '../..')
  for (const inside of [root, path.join(root, 'docs/x.json'), path.join(root, 'new/folder/x.json'), path.join(root, '..x')])
    expect(() => outside_repo(inside), inside).toThrow('inside the repo')
  const link = path.join(mkdtempSync(path.join(tmpdir(), 'rw-baseline-')), 'link')
  symlinkSync(root, link)
  expect(() => outside_repo(path.join(link, 'x.json'))).toThrow('inside the repo')
  rmSync(path.dirname(link), { recursive: true })
  // Where upper and lower case are the same folder (macOS), either one is inside
  if (existsSync(root.toUpperCase())) expect(() => outside_repo(path.join(root.toUpperCase(), 'new/x.json'))).toThrow('inside the repo')
  for (const outside of [path.join(tmpdir(), 'new/x.json'), `${root}-baseline`, path.join(root, '../..x')])
    expect(outside_repo(outside)).toBe(outside)
})

it('takes the middle score', () => {
  expect(middle([100, 78, 9, 99, 98])).toBe(98)
})
