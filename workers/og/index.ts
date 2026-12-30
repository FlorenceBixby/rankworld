// Share pictures: /og/<share token>/<version>.png, one per public bracket. A Worker of its own, so it
// stays as it is when the site moves to another framework. It only reads the database.
import harfbuzz from 'harfbuzzjs/hbjs.js'
import harfbuzzWasm from 'harfbuzzjs/hb.wasm'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm'
import type { Card } from '../../src/lib/ogcard'
import { draw, filesOf, wordsOf } from './draw'
import { handle, type Deps, type Env } from './handler'
import { makeShaper } from './shaper'
import type { Font } from './text'

async function asset(env: Env, path: string): Promise<Response> {
  const res = await env.ASSETS.fetch(`https://assets.local${path}`)
  if (!res.ok) throw new Error(`asset ${path} answered ${res.status}`)
  return res
}

async function load(env: Env) {
  const [instance, fonts] = await Promise.all([
    WebAssembly.instantiate(harfbuzzWasm),
    asset(env, '/fonts.json').then(r => r.json() as Promise<Font[]>),
    initWasm(resvgWasm).catch((e: unknown) => { if (!/already/i.test(String(e))) throw e }),
  ])
  return { shaper: makeShaper(harfbuzz(instance)), fonts }
}

let ready: ReturnType<typeof load> | undefined

async function drawCard(card: Card, env: Env): Promise<Uint8Array | null> {
  ready ??= load(env)
  const { shaper, fonts } = await ready.catch(e => { ready = undefined; throw e })
  const words = wordsOf(card, fonts)
  if (!words) return null
  await Promise.all(filesOf(words).filter(f => !shaper.has(f)).map(async f => shaper.add(f, await (await asset(env, f)).arrayBuffer())))
  const picture = new Resvg(draw(words, shaper), { font: { loadSystemFonts: false } })
  try {
    const image = picture.render()
    try { return image.asPng() } finally { image.free() }
  } finally {
    picture.free()
  }
}

export default {
  fetch(req: Request, env: Env, ctx: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    const cache = (caches as unknown as { default: Deps['cache'] }).default
    return handle(req, env, { draw: drawCard, cache, waitUntil: work => ctx.waitUntil(work), now: Date.now })
  },
}
