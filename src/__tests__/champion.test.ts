import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ChampionPanel from '@/components/ChampionPanel'
import { championShareText, shareLink } from '@/lib/share'

const url = 'https://rankworld.net/b/abc'

describe('ChampionPanel', () => {
  const html = renderToStaticMarkup(createElement(ChampionPanel, { champion: 'Rocky', copied: false, onShare: () => {} }))

  it('names the champion and lets a long name wrap', () => {
    expect(html).toMatch(/overflow-wrap:anywhere[^>]*>🏆 Champion: Rocky</)
  })

  it('offers a next step after the last pick', () => {
    expect(html).toContain('href="/browse"')
    expect(html).toContain('href="/create"')
    expect(html).toContain('Share result')
  })

  it('confirms a copy on the button that was pressed', () => {
    const copied = renderToStaticMarkup(createElement(ChampionPanel, { champion: 'Rocky', copied: true, onShare: () => {} }))
    expect(copied).toContain('✓ Copied')
  })
})

describe('sharing a champion', () => {
  const text = championShareText('Rocky', 'Best Sports Movie')

  it('names the champion without claiming the sharer picked it', () => {
    expect(text).toBe('“Best Sports Movie” champion: Rocky. Who would you pick?')
  })

  it('sends the text to the share sheet', async () => {
    const share = vi.fn(async () => {})
    await shareLink({ share }, 't', url, text)
    expect(share).toHaveBeenCalledWith({ title: 't', url, text })
  })

  it('copies the text with the link', async () => {
    const writeText = vi.fn(async () => {})
    expect(await shareLink({ writeText }, 't', url, text)).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(`${text} ${url}`)
  })
})
