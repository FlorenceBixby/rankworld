import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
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
afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close() } })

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
      description: ['Pick "one" > none'],
      robots: [],
      canonical: ['https://rankworld.net/b/x'],
      share: { 'og:title': ['Salt'], 'og:image': ['/og.png'], 'twitter:card': ['summary'] },
      jsonld: [{ '@type': 'ItemList', name: 'a < b' }],
      h1: ['Salt & Vinegar'],
    })
  })

  it('finds details sent after <body>, attributes in any order, and single quotes', () => {
    const d = page_details(`<html><body><p>x</p><title>Late</title><meta content='noindex' name='robots'><link href="/c" rel="canonical"></body></html>`)
    expect([d.title, d.robots, d.canonical]).toEqual([['Late'], ['noindex'], ['/c']])
  })

  it('copes with an empty page and broken JSON-LD', () => {
    expect(page_details('')).toMatchObject({ title: [], canonical: [], share: {}, jsonld: [], h1: [] })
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

  it('leaves /api/session out, and refuses it on rankworld.net', async () => {
    expect(PATHS).not.toContain('/api/session')
    const url = await site((_req, res) => { res.setHeader('Set-Cookie', ['rw_session=abc; Path=/', 'b=1']); res.end('{}') })
    const { answers } = await record(url, { pause: 0, paths: [], session: true })
    expect(answers['/api/session']).toMatchObject({ cookies: ['b', 'rw_session; Path=/'] })
    for (const live of ['https://rankworld.net', 'https://test.rankworld.net'])
      await expect(record(live, { pause: 0, paths: [], others: [], session: true })).rejects.toThrow('refused')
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
    expect(compare(a, b)).toEqual({ compared: 2, skipped: [], differences: [] })
    expect(a.versions).toEqual(['v1', 'v2'])
  })

  const change = (from: string, to: string) => () => page_site(PAGE.replace(from, to))
  it.each<[string, () => Promise<string>, string[]]>([
    ['status', () => page_site(PAGE, {}, 404), ['status']],
    ['title', change('<title>Salt', '<title>Sugar'), ['page.title.0']],
    ['description', change('Pick', 'Choose'), ['page.description.0']],
    ['canonical link', change('net/b/x', 'net/b/y'), ['page.canonical.0']],
    ['share tag', change('<meta name="twitter:card" content="summary"/>', ''), ['page.share.twitter:card.0']],
    ['JSON-LD', change('"ItemList"', '"Thing"'), ['page.jsonld.0.@type']],
    ['robots tag', change('</head>', '<meta name="robots" content="noindex"></head>'), ['page.robots.0']],
    ['heading', change('Vinegar</em>', 'Pepper</em>'), ['page.h1.0']],
    ['version tag', change('x-deploy-sha', 'other'), ['page.version_tag']],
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
    expect(compare(live, test)).toEqual({ compared: 1, skipped: ['http://rankworld.net/'], differences: [] })
    expect(fields(compare(live, { ...test, site: live.site }))).toEqual(['address'])
  })
})

it('refuses to write inside the repo', () => {
  const root = path.resolve(__dirname, '../..')
  for (const inside of [root, path.join(root, 'docs/x.json'), path.join(root, 'new/folder/x.json'), path.join(root, '..x')])
    expect(() => outside_repo(inside), inside).toThrow('inside the repo')
  for (const outside of [path.join(tmpdir(), 'new/x.json'), `${root}-baseline`, path.join(root, '../..x')])
    expect(outside_repo(outside)).toBe(outside)
})

it('takes the middle score', () => {
  expect(middle([100, 78, 9, 99, 98])).toBe(98)
})
