import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'fs'
import path from 'path'
import BrowseGrid from '@/components/BrowseGrid'

const brackets = [
  { id: '1', title: 'Best Pizza', category: 'Food', size: 8, share_token: 'tok1', created_at: 1700000000 },
  { id: '2', title: 'Best Films', category: 'Movies', size: 16, share_token: 'tok2', created_at: 1700000001 },
]

describe('BrowseGrid', () => {
  it('renders cards visible in the server HTML (no inline opacity:0 start state)', () => {
    const html = renderToStaticMarkup(createElement(BrowseGrid, { brackets }))
    expect(html).toContain('Best Pizza')
    expect(html).toContain('href="/b/best-films-tok2"')
    expect(html).not.toMatch(/opacity:\s*0/)
  })

  it('does not load framer-motion', () => {
    const src = readFileSync(path.join(__dirname, '../components/BrowseGrid.tsx'), 'utf8')
    expect(src).not.toContain('framer-motion')
    expect(src).not.toContain("'use client'")
  })
})
