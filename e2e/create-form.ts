// The create page's own code in a page by itself. Its last button waits for the human check, which
// these tests leave alone, so here a plain stand-in takes the place of that one component. Everything
// else is the page as it ships, and the bracket goes to the local site being tested.
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..')
/** Where the create page's code is. Change this when the page moves. */
const CREATE_PAGE = path.join(ROOT, 'app/create/page.tsx')

/** What the stand-in for the human check answers. */
export const ANSWER = 'stand-in'

const STAND_INS: Record<string, string> = {
  'human-check': `
    import { useEffect } from 'react'
    export default function StandIn({ onVerify }) { useEffect(() => { onVerify(${JSON.stringify(ANSWER)}) }, []); return null }`,
  'next/navigation': `export const useRouter = () => ({ push: to => location.assign(to) })`,
  'next/link': `import { createElement } from 'react'; export default props => createElement('a', props)`,
  'create-form': `
    import { createElement } from 'react'
    import { createRoot } from 'react-dom/client'
    import Page from ${JSON.stringify(CREATE_PAGE)}
    createRoot(document.getElementById('root')).render(createElement(Page))`,
}

export async function createForm(): Promise<string> {
  const { build } = await import('vite')
  const built = await build({
    root: ROOT, configFile: false, envFile: false, logLevel: 'error', publicDir: false,
    define: { 'process.env': '{}' },
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: [
      { find: '@/components/Turnstile', replacement: 'human-check' },
      { find: '@', replacement: path.join(ROOT, 'src') },
    ] },
    plugins: [{
      name: 'stand-ins', enforce: 'pre',
      resolveId: id => id in STAND_INS ? `\0${id}` : undefined,
      load: id => STAND_INS[id.slice(1)],
    }],
    build: { write: false, minify: false, rollupOptions: { input: 'create-form', output: { format: 'iife' } } },
  })
  const [{ output }] = [built].flat() as { output: { type: string; code?: string }[] }[]
  const code = output.find(o => o.type === 'chunk')!.code!
  // Should the real check ever slip in here, stop before a page loads it.
  if (code.includes('challenges.cloudflare.com')) throw new Error('the human check has no stand-in: see STAND_INS')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>New bracket</title><div id="root"></div><script>${code.replace(/<\/script/g, '<\\/script')}</script></html>`
}
