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
  ['a lost connection', lost, /Check your connection/],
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

  it('keeps the check when the save works', async () => {
    const drop = vi.fn()
    await sendCreate({ title: 'F', category: 'Other', size: 8, items: [], turnstileToken: 'p' }, drop, created as unknown as typeof fetch)
    expect(drop).not.toHaveBeenCalled()
  })

  it('does not invite a second copy when the reply cannot be read', async () => {
    const { attempt } = visit()
    await expect(attempt(reply(201, '<html>'))).rejects.toThrow('may have saved. Look in Browse')
  })

  it('is what the page uses, and its error is read out', () => {
    expect(page).toMatch(/sendCreate\([\s\S]{0,200}\(\) => setTsToken\(null\), fetch\)/)
    expect(page).toContain('<div role="alert"')
  })
})
