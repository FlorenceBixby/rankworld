import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { sendCreate } from '@/lib/createflow'

const page = readFileSync(path.join(__dirname, '../../app/create/page.tsx'), 'utf8')
const reply = (status: number, body: string) => async () => new Response(body, { status })
const refused = (status: number, error: string) => reply(status, JSON.stringify({ error }))
const created = reply(201, JSON.stringify({ id: 'i', shareToken: 'abc' }))
const lost = async (): Promise<Response> => { throw new TypeError('Failed to fetch') }

// The page's part: it keeps the check's answer until told to drop it, then the widget gives a new one.
function visit() {
  let passes = 0
  let pass: string | null = null
  const sent: string[] = []
  const attempt = (server: () => Promise<Response>) => {
    pass ??= `pass-${++passes}`
    return sendCreate(
      { title: 'Fruit', category: 'Other', size: 8, items: [], turnstileToken: pass },
      () => { pass = null },
      (async (_url: string, init: RequestInit) => {
        sent.push(JSON.parse(init.body as string).turnstileToken)
        return server()
      }) as unknown as typeof fetch,
    )
  }
  return { attempt, sent }
}

const cases: [string, () => Promise<Response>, RegExp][] = [
  ['a title that is refused', refused(400, 'Title must be 2–120 characters'), /^Title must be 2–120 characters\. Go back to fix it/],
  ['an item that is refused', refused(400, 'Each item must be 1–80 characters'), /^Each item must be 1–80 characters\. Go back to fix it/],
  ['words that are not allowed', refused(422, 'Content violates community guidelines'), /^Content violates community guidelines\. Go back to fix it/],
  ['a check that did not pass', refused(403, 'Captcha failed'), /human check didn’t go through/],
  ['a conflict', refused(409, 'Conflict'), /That didn’t save/],
  ['too many tries', refused(429, 'Too many requests'), /Wait a minute/],
  ['an error page', reply(500, '<html>'), /That didn’t save/],
]

describe('Create after a save that did not go through', () => {
  it.each(cases)('asks for a new check and says what to do: %s', async (_name, server, words) => {
    const { attempt, sent } = visit()
    const message = await attempt(server).then(() => '', (e: Error) => e.message)
    await expect(attempt(created)).resolves.toBe('abc')
    expect(sent).toEqual(['pass-1', 'pass-2'])
    expect(message).toMatch(words)
    expect(message).toContain('What you typed is still here.')
  })

  const unsure = 'We can’t tell if that saved. Open Browse in a new tab to check. If it isn’t there, press Create again when the check below is done.'
  it.each([
    ['a lost connection', lost],
    ['a bad gateway', reply(502, '<html>')],
    ['an unavailable server', reply(503, '')],
    ['a gateway that gave up', reply(504, '<html>')],
    ['an error from the edge', reply(524, 'timeout')],
  ] as [string, () => Promise<Response>][])('does not invite a second copy after %s', async (_name, server) => {
    const { attempt, sent } = visit()
    await expect(attempt(server)).rejects.toThrow(unsure)
    await expect(attempt(created)).resolves.toBe('abc')
    expect(sent).toEqual(['pass-1', 'pass-2'])
  })

  it('keeps the check when the save works', async () => {
    const drop = vi.fn()
    await sendCreate({ title: 'F', category: 'Other', size: 8, items: [], turnstileToken: 'p' }, drop, created as unknown as typeof fetch)
    expect(drop).not.toHaveBeenCalled()
  })

  it('does not invite a second copy when the reply cannot be read', async () => {
    const { attempt } = visit()
    await expect(attempt(reply(201, '<html>'))).rejects.toThrow('may have saved. Look in Browse in a new tab before')
  })

  it('is what the page uses, and its error is read out', () => {
    expect(page).toMatch(/sendCreate\([\s\S]{0,200}\(\) => setTsToken\(null\), fetch\)/)
    expect(page).toContain('<div role="alert"')
  })
})

describe('Create when the check does not load', () => {
  it('says so and offers to load it again, without turning Create on', () => {
    expect(page).toMatch(/<Turnstile\s+key=\{checkKey\}/)
    expect(page).toContain('onError={() => { setFailedKey(checkKey); setReloading(false) }}')
    expect(page).toContain('The human check didn’t load or finish. Check your connection or ad blocker, then try again.')
    expect(page).toContain('setFailedKey(null); setReloading(false); onTsVerify(t)')
    // Off without a pass, with or without the busy state in the same attribute.
    expect(page).toMatch(/ disabled=\{(submitting \|\| )?!tsToken\}/)
  })
})

describe('Create left while saving', () => {
  it('does not pull the visitor to the new bracket', () => {
    expect(page).toContain('return () => { here.current = false }')
    expect(page).toContain('if (here.current) router.push(')
  })
})

describe('a second press on Try again', () => {
  const press = page.match(/const tryCheckAgain = \(\) => \{[\s\S]*?\n  \}/)?.[0] ?? ''
  it('is ignored while the check reloads, and focus stays on the button', () => {
    expect(press).toContain('if (reloading) return')
    expect(press).toContain('setCheckKey(k => k + 1)')
    expect(press).not.toContain('focus')
    expect(press).not.toContain('setFailedKey')
    expect(page).toContain('aria-disabled={reloading || undefined}')
  })
  it('lands on nothing that acts once the check passes and the button goes', () => {
    expect(page).toContain('if (document.activeElement === retryRef.current) actionsRef.current?.focus()')
    expect(page).toContain('<div ref={actionsRef} tabIndex={-1}')
  })
})

describe('Browse, named in a message', () => {
  it('is a link that opens in a new tab, so what was typed stays', () => {
    expect(page).toContain('<a key={i} href="/browse" target="_blank" rel="noopener"')
    expect(page).toContain("message.split(/(Browse)/)")
  })
})
