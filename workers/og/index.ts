// Share pictures: /og/<share token>/<version>.png, one per public bracket. A Worker of its own, so it
// stays as it is when the site moves to another framework. It only reads the database.
import harfbuzz from 'harfbuzzjs/hbjs.js'
import harfbuzzWasm from 'harfbuzzjs/hb.wasm'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm'
import type { Card } from '../../src/lib/ogcard'
import fonts from './assets/fonts.json'
import { draw, filesOf, wordsOf } from './draw'
import { handle, type Deps, type Env } from './handler'
import { FONT_LIMIT, sharedWork, type Wait } from './shared'
import { makeShaper } from './shaper'
import type { Font } from './text'

// Ready before the first request. Started by a request, this would stop half way if that request is cut off.
await initWasm(resvgWasm)
const shaper = makeShaper(harfbuzz(new WebAssembly.Instance(harfbuzzWasm)))

const loading = sharedWork<void>(FONT_LIMIT)

/** Loads a font once for everyone: together they are 15 MB, and a Worker has 128. */
async function font(file: string, env: Env, wait: Wait): Promise<void> {
  if (shaper.has(file)) return
  await loading.get(file, async () => {
    const res = await env.ASSETS.fetch(`https://assets.local${file}`)
    if (!res.ok) throw new Error(`asset ${file} answered ${res.status}`)
    shaper.add(file, await res.arrayBuffer())
  }, wait)
}

async function drawCard(card: Card, env: Env, wait: Wait): Promise<Uint8Array | null> {
  const words = wordsOf(card, fonts as Font[])
  if (!words) return null
  await Promise.all(filesOf(words).map(file => font(file, env, wait)))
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
