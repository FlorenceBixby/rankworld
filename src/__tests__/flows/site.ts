// Runs the site's API inside the test: a plain Request goes in, a plain Response comes out.
// flows.test.ts knows nothing about how the site is built. To run it against another build of the
// site, change only `routes` below. For a Hono API it becomes
//   const { api } = await import('../../api/app')
//   return async req => api.fetch(req, h.env, ctxStub)
// where ctxStub is { waitUntil: () => {}, passThroughOnException: () => {} }. Import the API app itself,
// not the Worker's entry file, which also pulls in the pages and static files.
//
// The database here has only what the site uses: prepare, bind, first, all and run. It has no batch,
// raw or exec, so code that starts using one of those fails here until it is added to `statement`.
import { vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// node:sqlite, loaded at runtime (same reason as backup.test.ts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite')

/** The human check says yes to this answer and no to every other one. */
export const HUMAN = 'a-person'
export const SECRET = 'made-up-for-tests'
const CHECK = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

const h = vi.hoisted(() => ({ env: {} as Record<string, unknown> }))
vi.mock('@cloudflare/next-on-pages', () => ({ getRequestContext: () => ({ env: h.env }) }))

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>
type Route = Record<string, unknown>

async function routes(): Promise<(req: Request) => Promise<Response>> {
  const table: [RegExp, Route][] = [
    [/^\/api\/brackets$/, await import('../../../app/api/brackets/route')],
    [/^\/api\/brackets\/([^/]+)$/, await import('../../../app/api/brackets/[id]/route')],
    [/^\/api\/brackets\/([^/]+)\/report$/, await import('../../../app/api/brackets/[id]/report/route')],
  ]
  return async req => {
    const { pathname } = new URL(req.url)
    for (const [pattern, route] of table) {
      const found = pattern.exec(pathname)
      if (!found) continue
      const handler = route[req.method] as Handler | undefined
      if (!handler) return new Response(null, { status: 405 })
      return handler(req, { params: Promise.resolve({ id: decodeURIComponent(found[1] ?? '') }) })
    }
    return new Response('Not found', { status: 404 })
  }
}

export interface Site {
  send: (req: Request) => Promise<Response>
  /** Reads or changes the database directly, for what a visitor can't do (such as letting time pass). */
  sql: (query: string, ...values: (string | number)[]) => Record<string, unknown>[]
  /** How often the human check was asked. */
  checks: () => number
  /** The fields of each question to the human check, by the names they were sent under. */
  asked: Record<string, unknown>[]
  /** What happens to the next questions to the human check: answered as usual, met with an error, or lost on the way. */
  humanCheck: (now: 'works' | 'error' | 'unreachable') => void
  /** Addresses outside the site that something tried to reach. Always empty in a good run. */
  strays: string[]
}

/** A new site with an empty memory and its own database, built from every migration. */
export async function openSite(): Promise<Site> {
  vi.resetModules()
  const db = new DatabaseSync(':memory:')
  const dir = join(process.cwd(), 'migrations')
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) db.exec(readFileSync(join(dir, f), 'utf8'))

  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => statement(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  })
  h.env.DB = { prepare: (sql: string) => statement(sql) }
  h.env.TURNSTILE_SECRET_KEY = SECRET

  // Nothing leaves this process: the human check is answered here and any other address is an error.
  // Like the real one it takes a posted form or JSON, and needs the site's secret and the visitor's answer.
  const asked: Site['asked'] = []
  let state = 'works'
  const strays: string[] = []
  vi.stubGlobal('fetch', async (to: string | URL | Request, init?: RequestInit) => {
    const url = to instanceof Request ? to.url : String(to)
    if (url !== CHECK) {
      strays.push(url)
      throw new Error(`the tests must not reach ${url}`)
    }
    const req = new Request(to, init)
    if (req.method !== 'POST') return new Response(null, { status: 405 })
    const type = req.headers.get('content-type') ?? '', body = await req.text()
    const fields: Record<string, unknown> = type.startsWith('application/json') ? JSON.parse(body)
      : type.startsWith('application/x-www-form-urlencoded') ? Object.fromEntries(new URLSearchParams(body)) : {}
    asked.push(fields)
    if (state === 'unreachable') throw new TypeError('fetch failed')
    if (state === 'error') return new Response('<h1>Service unavailable</h1>', { status: 503, headers: { 'Content-Type': 'text/html' } })
    return Response.json({ success: fields.secret === SECRET && fields.response === HUMAN })
  })

  // Whatever serves the site turns an exception into a 500, so a visitor gets an answer here too.
  const handle = await routes()
  const send: Site['send'] = async req => {
    try { return await handle(req) } catch { return Response.json({}, { status: 500 }) }
  }
  return { send, humanCheck: now => { state = now }, sql: (query, ...values) => db.prepare(query).all(...values), checks: () => asked.length, asked, strays }
}
