#!/usr/bin/env node
/**
 * scripts/baseline.mjs  —  what a site answers, written down, so two sites can be compared.
 *
 *   node scripts/baseline.mjs record <site> <file.json>       every address below: status, redirect, page details, headers
 *   node scripts/baseline.mjs compare <a.json> <b.json>       lists the differences; exit 1 if there are any
 *                       [--ignore-headers=name,name]          leave out headers that are meant to change
 *                       [--accept-unanswered=name,name]       go on although these gave no answer in either record: a full
 *                                                             address, or a host name for all of its addresses
 *   node scripts/baseline.mjs shots <site> <folder>           phone and desktop pictures of each kind of page
 *   node scripts/baseline.mjs compare-shots <a> <b>           counts the pixels that differ; exit 1 if there are any
 *   node scripts/baseline.mjs lighthouse <site> <folder>      five runs per kind of page, phone and desktop, middle scores
 *
 * <site> is an origin, such as https://rankworld.net or http://localhost:8788.
 *
 * `record` only sends GET requests, one at a time, with a pause between them. `shots` and `lighthouse` open
 * one page at a time in a browser, which fetches that page's files together. Both leave out the human check
 * and the visit counter, so bracket pages say the check didn't load; `shots` also stops anything but a GET.
 * Results go outside the repo; a path inside it is refused.
 *
 * GET /api/session starts a visit, which is more than reading, so it is left out unless you add --session
 * to `record`. That works only on a local build and on preview.rankworld.pages.dev.
 */

import { execFileSync } from 'child_process'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'

const ROOT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..'))
const DOMAIN = 'rankworld.net'
/** The only places --session works. */
const SESSION_HOSTS = ['localhost', '127.0.0.1', 'preview.rankworld.pages.dev']
const sleep = ms => new Promise(r => setTimeout(r, ms))

// ── addresses ─────────────────────────────────────────────────────────────────

const FEATURED = [
  'greatest-video-games-of-all-time-3NrxlDp64M', 'greatest-novels-of-all-time-yUP4jbBFet',
  'best-sitcoms-of-all-time-ZwfUOnbBJX', 'best-breakfast-foods-6G4tBG93Zs',
  'best-sports-movies-of-all-time-PvUjXbGw4l', 'best-tv-dramas-of-all-time-nK6biDa9GI',
  'greatest-albums-of-all-time-UwbyO9ZqOH', 'best-fast-food-chains-in-america-eZQHxgxqoZ',
  'greatest-athletes-of-all-time-gGWjKTdJsq', 'best-animated-movies-of-all-time-96fxLnQrg8',
]

/** Asked of every site. */
export const PATHS = [
  '/', '/browse', '/browse?category=Movies', '/browse?category=nope', '/create',
  ...FEATURED.map(b => `/b/${b}`),
  // The other ways to write one bracket's address: token, id, other words in front
  '/b/3NrxlDp64M', '/b/xCq1S4KQGRjd', '/b/other-words-3NrxlDp64M',
  // A slash at the end
  '/browse/', '/create/', '/b/3NrxlDp64M/', '/browse/?category=Movies',
  // Not there
  '/nope', '/nope/', '/b', '/b/nope', '/api/nope',
  // Not /favicon.ico: there is none, and Cloudflare's cache shortens that 404 for a while after it is first asked for
  '/sitemap.xml', '/robots.txt', '/og.png',
  '/api/brackets', '/api/brackets?page=1', '/api/brackets?page=x',
  '/api/brackets/xCq1S4KQGRjd', '/api/brackets/3NrxlDp64M', '/api/brackets/nope', '/api/brackets/xCq1S4KQGRjd/report',
]

/** Asked only when the site is https://rankworld.net: its other names, and plain http. */
export const DOMAIN_ADDRESSES = [
  ...['/', '/browse?category=Movies'].map(p => `http://${DOMAIN}${p}`),
  ...['/', '/browse?category=Movies'].map(p => `http://www.${DOMAIN}${p}`),
  ...['/', '/browse?category=Movies', '/robots.txt', '/og.png', '/sitemap.xml'].map(p => `https://www.${DOMAIN}${p}`),
  ...['/', '/browse?category=Movies', '/robots.txt'].map(p => `https://rankworld.pages.dev${p}`),
]

/** The kinds of page to picture and measure. */
const KINDS = {
  home: '/', browse: '/browse', create: '/create',
  bracket8: `/b/${FEATURED[9]}`, bracket16: `/b/${FEATURED[0]}`,
}

// ── reading one answer ────────────────────────────────────────────────────────

// These change from one request to the next on the same site, so they say nothing about the site.
const CHANGING = new Set(['date', 'age', 'expires', 'cf-ray', 'cf-cache-status', 'nel', 'report-to', 'server-timing',
  'link', 'content-length', 'content-encoding', 'transfer-encoding', 'connection', 'keep-alive', 'location', 'set-cookie'])
// Cloudflare adds these to the Link header only once it has the page's early hints ready. Its other entries are kept.
const HINTS = /;\s*rel="?(?:preload|modulepreload|preconnect)\b/i
// These change with each build. That they are sent is what matters.
const PRESENT = new Set(['etag', 'last-modified'])

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = s => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, name) =>
  name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)))

/** The attributes of every <name> tag, and what stands between it and its closing tag. */
function tags(html, name) {
  const found = []
  for (const part of html.split(new RegExp(`<${name}(?=[\\s>/])`, 'i')).slice(1)) {
    const open = part.match(/^(?:[^>"']|"[^"]*"|'[^']*')*>/)?.[0]
    if (!open) continue
    const attrs = {}
    for (const [, key, double, single, bare] of open.matchAll(/([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g))
      attrs[key.toLowerCase()] = decode(double ?? single ?? bare)
    const rest = part.slice(open.length)
    const end = rest.toLowerCase().indexOf(`</${name}`)
    found.push({ attrs, inner: end < 0 ? '' : rest.slice(0, end) })
  }
  return found
}

const text = html => decode(html.split('<').map((s, i) => i ? s.slice(s.indexOf('>') + 1) : s).join('')).trim()

/** What a search engine or a link preview reads from a page. */
export function page_details(html) {
  // Every <meta> by its name: description, robots, googlebot, viewport, share tags and the rest.
  // Which release answered changes every time, so its tag is left to read().
  /** @type {Record<string, string[]>} */
  const meta = {}
  for (const { attrs } of tags(html, 'meta')) {
    const name = 'charset' in attrs ? 'charset' : (attrs.name ?? attrs.property ?? attrs['http-equiv'] ?? '(no name)').toLowerCase()
    if (name !== 'x-deploy-sha') (meta[name] ??= []).push(name === 'charset' ? attrs.charset.toLowerCase() : attrs.content ?? '')
  }
  const links = tags(html, 'link').map(l => l.attrs)
  const rel = name => links.filter(l => l.rel?.toLowerCase().split(/\s+/).includes(name))
  return {
    lang: tags(html, 'html')[0]?.attrs.lang ?? null,
    // Anywhere in the page, because Next.js sometimes sends it late, after <body>. Drawings can have a <title> too: leave those out.
    title: tags(html.split(/<svg(?=[\s>])/i).map((s, i) => i ? s.slice(s.toLowerCase().indexOf('</svg')) : s).join(''), 'title').map(t => text(t.inner)),
    meta,
    canonical: rel('canonical').map(l => l.href),
    alternate: rel('alternate').map(l => [l.hreflang, l.type, l.href].filter(Boolean).join(' ')),
    jsonld: tags(html, 'script').filter(s => s.attrs.type === 'application/ld+json').map(s => {
      try { return JSON.parse(s.inner) } catch { return 'not valid JSON' }
    }),
    h1: tags(html, 'h1').map(t => text(t.inner)),
  }
}

/** A cookie's name and settings. Never its value, and only that it has an end date, not which. */
export function cookie_shape(line) {
  const [pair, ...settings] = line.split(';').map(s => s.trim())
  return [pair.split('=')[0], ...settings.map(s => /^expires=/i.test(s) ? 'Expires' : s).sort()].join('; ')
}

async function read(url) {
  let r, body
  for (let i = 1; ; i++) {
    try {
      r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'rankworld-baseline', Accept: '*/*' } })
      body = Buffer.from(await r.arrayBuffer())
      break
    } catch (e) {
      if (i === 3) return { answer: { no_answer: e.cause?.code ?? e.name } }
      await sleep(1000)
    }
  }
  const headers = {}
  for (const [name, value] of r.headers) if (!CHANGING.has(name)) headers[name] = PRESENT.has(name) ? 'sent' : value
  const link = r.headers.get('link')?.split(/,\s*(?=<)/).filter(l => !HINTS.test(l)).join(', ')
  if (link) headers.link = link
  const answer = { status: r.status, headers, cookies: r.headers.getSetCookie().map(cookie_shape).sort() }
  const location = r.headers.get('location')
  if (location !== null) {
    // "/browse" and "https://this-site/browse" take a visitor to the same place
    const to = new URL(location, url)
    answer.redirect = to.origin === new URL(url).origin ? to.pathname + to.search + to.hash : to.href
  }
  let version
  if (/^text\/html/.test(headers['content-type'] ?? '')) {
    const html = body.toString()
    // Which release answered changes every time, so it is noted but not compared
    version = tags(html, 'meta').find(t => t.attrs.name === 'x-deploy-sha')?.attrs.content
    Object.assign(answer, { page: { ...page_details(html), version_tag: version !== undefined } })
  } else {
    answer.body = `${body.length} bytes, sha256 ${createHash('sha256').update(body).digest('hex').slice(0, 16)}`
  }
  return { answer, version }
}

/** Reads every address, one after the other. */
export async function record(site, { session = false, pause = 300, paths = PATHS, others = DOMAIN_ADDRESSES } = {}) {
  const { origin, hostname } = new URL(site)
  if (session && !SESSION_HOSTS.includes(hostname))
    throw new Error(`--session starts a visit, so it only works on ${SESSION_HOSTS.join(', ')}, not ${hostname}`)
  const addresses = [...paths, ...(session ? ['/api/session'] : []), ...(origin === `https://${DOMAIN}` ? others : [])]
  const versions = new Set()
  /** @type {Record<string, any>} */
  const answers = {}
  for (const address of addresses) {
    const { answer, version } = await read(new URL(address, origin).href)
    answers[address] = answer
    if (version) versions.add(version)
    await sleep(pause)
  }
  return { site: origin, recorded: new Date().toISOString(), versions: [...versions], answers }
}

// ── comparing two records ─────────────────────────────────────────────────────

/** Every value in an object with its place, such as "headers.vary". The order of keys doesn't matter; an empty list is no value. */
function flat(value, at = '', out = {}) {
  if (value && typeof value === 'object')
    for (const key of Object.keys(value)) flat(value[key], at ? `${at}.${key}` : key, out)
  else out[at] = JSON.stringify(value)
  return out
}

/**
 * @param {{ site: string, answers: Record<string, any> }} a
 * @param {{ site: string, answers: Record<string, any> }} b
 * @param {{ ignore_headers?: string[], accept_unanswered?: string[] }} [options]
 * @returns {{ same: boolean, compared: number, skipped: string[], unanswered: { address: string, why: string, accepted: boolean }[],
 *   differences: { address: string, field: string, a: string, b: string }[] }}
 *   same       — something was compared, nothing differs, and every unanswered address was accepted
 *   compared   — addresses that answered in both records
 *   skipped    — rankworld.net's other names, when only one of two different sites has them
 *   unanswered — addresses that gave no answer in either record, so nothing is known about them
 */
export function compare(a, b, { ignore_headers = [], accept_unanswered = [] } = {}) {
  const ignored = new Set(ignore_headers.map(h => `headers.${h.toLowerCase()}`))
  const differences = [], skipped = [], unanswered = []
  let compared = 0
  for (const address of new Set([...Object.keys(a.answers), ...Object.keys(b.answers)])) {
    const [x, y] = [a.answers[address], b.answers[address]]
    if (!x || !y) {
      if (/^https?:/.test(address) && a.site !== b.site) skipped.push(address)
      else differences.push({ address, field: 'address', a: x ? 'recorded' : 'missing', b: y ? 'recorded' : 'missing' })
      continue
    }
    if (x.no_answer && y.no_answer) {
      const host = /^https?:/.test(address) ? new URL(address).hostname : null
      const accepted = accept_unanswered.some(name => name === address || name === host)
      unanswered.push({ address, why: [...new Set([x.no_answer, y.no_answer])].join(', '), accepted })
      continue
    }
    if (!x.no_answer && !y.no_answer) compared++
    const [fx, fy] = [flat(x), flat(y)]
    for (const field of new Set([...Object.keys(fx), ...Object.keys(fy)]))
      if (fx[field] !== fy[field] && !ignored.has(field))
        differences.push({ address, field, a: fx[field] ?? 'none', b: fy[field] ?? 'none' })
  }
  if (compared === 0) differences.push({ address: '(all)', field: 'address', a: 'nothing to compare', b: 'nothing to compare' })
  return { same: differences.length === 0 && unanswered.every(u => u.accepted), compared, skipped, unanswered, differences }
}

// ── pictures ──────────────────────────────────────────────────────────────────

const SCREENS = {
  phone: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 } },
}

/** The human check and the visit counter. */
const LEFT_OUT = ['challenges.cloudflare.com', 'static.cloudflareinsights.com', 'cloudflareinsights.com']

async function shots(site, folder) {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch()
  try {
    for (const [screen, options] of Object.entries(SCREENS)) {
      const context = await browser.newContext({ ...options, reducedMotion: 'reduce', colorScheme: 'light' })
      // Only read, and leave out what isn't part of the page
      await context.route('**/*', route => {
        const request = route.request(), { hostname, pathname } = new URL(request.url())
        const left_out = LEFT_OUT.includes(hostname) || pathname.startsWith('/cdn-cgi/')
        return request.method() === 'GET' && !left_out ? route.continue() : route.abort()
      })
      for (const [kind, path] of Object.entries({ ...KINDS, missing: '/nope' })) {
        const page = await context.newPage()
        await page.goto(new URL(path, site).href, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)
        await sleep(1500)
        await page.screenshot({ path: join(folder, `${kind}-${screen}.png`), fullPage: true, animations: 'disabled' })
        await page.close()
        console.log(`${kind}-${screen}.png`)
      }
      await context.close()
    }
  } finally { await browser.close() }
}

/** Pixels that differ, per picture. The browser reads the files, so no image package is needed. */
async function compare_shots(a, b) {
  const { chromium } = await import('@playwright/test')
  const pngs = folder => readdirSync(folder).filter(f => f.endsWith('.png'))
  const names = [...new Set([...pngs(a), ...pngs(b)])].sort()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let wrong = names.length === 0 ? 1 : 0
    if (wrong) console.log('No pictures to compare')
    for (const name of names) {
      const files = [a, b].map(folder => join(folder, name))
      const missing = files.find(f => !existsSync(f))
      const result = missing ? `missing in ${dirname(missing)}` : await page.evaluate(async urls => {
        const [x, y] = await Promise.all(urls.map(async url => {
          const image = new Image()
          image.src = url
          await image.decode()
          const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')
          canvas.drawImage(image, 0, 0)
          return canvas.getImageData(0, 0, image.width, image.height)
        }))
        if (x.width !== y.width || x.height !== y.height) return `${x.width}x${x.height} and ${y.width}x${y.height}`
        let count = 0
        for (let i = 0; i < x.data.length; i += 4)
          if ([0, 1, 2, 3].some(c => Math.abs(x.data[i + c] - y.data[i + c]) > 8)) count++
        return count && `${count} of ${x.width * x.height} pixels differ`
      }, files.map(f => `data:image/png;base64,${readFileSync(f).toString('base64')}`))
      if (result) wrong++
      console.log(`${name}: ${result || 'same'}`)
    }
    return wrong
  } finally { await browser.close() }
}

// ── Lighthouse ────────────────────────────────────────────────────────────────

const RUNS = 5
export const middle = numbers => numbers.toSorted((x, y) => x - y)[Math.floor(numbers.length / 2)]

/** One run. Lighthouse now and then fails to record a page load and says to run it again, so it gets three tries. */
function measure(url, screen, file, tries = 3) {
  try {
    // Fetched when needed instead of added to package.json: it is large and only used here
    execFileSync('npx', ['--yes', 'lighthouse@13.9.1', url, '--quiet', '--output=json', `--output-path=${file}`,
      '--only-categories=performance,accessibility,best-practices,seo', '--chrome-flags=--headless=new', '--no-enable-error-reporting',
      '--blocked-url-patterns=*/cdn-cgi/rum*', ...LEFT_OUT.map(host => `--blocked-url-patterns=*://${host}/*`), ...(screen === 'desktop' ? ['--preset=desktop'] : [])], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (e) {
    if (tries > 1) return measure(url, screen, file, tries - 1)
    throw new Error(`Lighthouse failed three times on ${url}: ${e.stderr}`)
  }
  const { categories, audits } = JSON.parse(readFileSync(file, 'utf8'))
  return {
    ...Object.fromEntries(Object.entries(categories).map(([name, c]) => [name, Math.round(c.score * 100)])),
    lcp_ms: Math.round(audits['largest-contentful-paint'].numericValue),
    cls: Number(audits['cumulative-layout-shift'].numericValue.toFixed(3)),
    tbt_ms: Math.round(audits['total-blocking-time'].numericValue),
  }
}

function lighthouse(site, folder) {
  const summary = {}
  for (const [kind, path] of Object.entries(KINDS)) for (const screen of ['phone', 'desktop']) {
    const runs = []
    for (let i = 1; i <= RUNS; i++)
      runs.push(measure(new URL(path, site).href, screen, join(folder, `${kind}-${screen}-${i}.json`)))
    const name = `${kind}-${screen}`
    summary[name] = Object.fromEntries(Object.keys(runs[0]).map(key => [key, middle(runs.map(r => r[key]))]))
    console.log(name, JSON.stringify(summary[name]))
  }
  writeFileSync(join(folder, 'summary.json'), JSON.stringify({ site, recorded: new Date().toISOString(), runs: RUNS, middle: summary }, null, 2))
}

// ── main ──────────────────────────────────────────────────────────────────────

/** The full path, or an error if it is inside this repo. Compares the folders themselves, so another way to write one doesn't matter. */
export function outside_repo(path) {
  const full = resolve(path), root = statSync(ROOT)
  let folder = full
  while (!existsSync(folder)) folder = dirname(folder)
  for (folder = realpathSync(folder); ; folder = dirname(folder)) {
    const { dev, ino } = statSync(folder)
    if (dev === root.dev && ino === root.ino) throw new Error(`${full} is inside the repo; choose a place outside it`)
    if (folder === dirname(folder)) return full
  }
}

async function main([command, one, two, ...options]) {
  const usage = () => {
    console.error('Usage: node scripts/baseline.mjs <record|shots|lighthouse> <site> <output>  or  <compare|compare-shots> <a> <b>')
    return 2
  }
  if (!one || !two) return usage()
  if (['record', 'shots', 'lighthouse'].includes(command)) {
    const site = new URL(one).origin
    const out = outside_repo(two)
    mkdirSync(command === 'record' ? dirname(out) : out, { recursive: true })
    if (command === 'shots') await shots(site, out)
    if (command === 'lighthouse') lighthouse(site, out)
    if (command === 'record') {
      const result = await record(site, { session: options.includes('--session') })
      if (Object.values(result.answers).every(x => x.no_answer)) throw new Error(`${site} gave no answer to anything; nothing recorded`)
      writeFileSync(out, JSON.stringify(result, null, 2))
      const silent = Object.entries(result.answers).filter(([, x]) => x.no_answer)
      console.log(`${Object.keys(result.answers).length} addresses recorded in ${out}`)
      for (const [address, { no_answer }] of silent) console.log(`No answer: ${address} (${no_answer})`)
      if (result.versions.length > 1) console.log(`Two releases answered (${result.versions.join(', ')}). Wait a few minutes and record again.`)
    }
    return 0
  }
  if (command === 'compare-shots') return await compare_shots(one, two) ? 1 : 0
  if (command !== 'compare') return usage()
  const [a, b] = [one, two].map(file => JSON.parse(readFileSync(file, 'utf8')))
  const list = name => options.find(o => o.startsWith(`--${name}=`))?.slice(name.length + 3).split(',').filter(Boolean) ?? []
  const ignore_headers = list('ignore-headers')
  const { same, compared, skipped, unanswered, differences } = compare(a, b, { ignore_headers, accept_unanswered: list('accept-unanswered') })
  console.log(`A: ${a.site} ${a.recorded}\nB: ${b.site} ${b.recorded}`)
  for (const d of differences) console.log(`\n${d.address}  ${d.field}\n  A: ${d.a}\n  B: ${d.b}`)
  if (ignore_headers.length) console.log(`\nHeaders left out: ${ignore_headers.join(', ')}`)
  if (skipped.length) console.log(`\nOnly one site has these names, so they were not compared:\n  ${skipped.join('\n  ')}`)
  if (unanswered.length) console.log(`\nNo answer in either record, so not compared:\n  ${unanswered.map(u => `${u.address} (${u.why})${u.accepted ? ', accepted' : ''}`).join('\n  ')}`)
  const open = unanswered.filter(u => !u.accepted).length
  console.log(`\n${compared} addresses compared, ${differences.length} difference(s), ${unanswered.length} without an answer${open ? ` (${open} not accepted)` : ''}`)
  return same ? 0 : 1
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(`ERROR: ${e.message}`); process.exit(2) })
}
