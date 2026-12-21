import { describe, it, expect, vi } from 'vitest'
import { shareLink } from '@/lib/share'

const url = 'https://rankworld.net/b/abc'
const named = (name: string) => Object.assign(new Error(name), { name })

describe('shareLink', () => {
  it('uses the share sheet and leaves the clipboard alone', async () => {
    const share = vi.fn(async () => {})
    const writeText = vi.fn(async () => {})
    expect(await shareLink({ share, writeText }, 'Best pizza', url)).toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: 'Best pizza', url })
    expect(writeText).not.toHaveBeenCalled()
  })

  it('does nothing more when the share sheet is closed', async () => {
    const writeText = vi.fn(async () => {})
    const share = async () => { throw named('AbortError') }
    expect(await shareLink({ share, writeText }, 't', url)).toBe('cancelled')
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link when sharing fails or is unavailable', async () => {
    const writeText = vi.fn(async () => {})
    const share = async () => { throw named('NotAllowedError') }
    expect(await shareLink({ share, writeText }, 't', url)).toBe('copied')
    expect(await shareLink({ writeText }, 't', url)).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(url)
  })

  it('reports failure when the link cannot be copied', async () => {
    const writeText = async () => { throw named('NotAllowedError') }
    expect(await shareLink({ writeText }, 't', url)).toBe('failed')
    expect(await shareLink({}, 't', url)).toBe('failed')
  })
})
