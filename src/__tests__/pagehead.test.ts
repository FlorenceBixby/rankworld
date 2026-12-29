import { describe, it, expect, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { readFileSync } from 'fs'
import path from 'path'
import CreatePage from '../../app/create/page'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))

const read = (file: string) => readFileSync(path.join(__dirname, '../..', file), 'utf8')
const count = (html: string, re: RegExp) => [...html.matchAll(re)].length

describe('create page details', () => {
  const html = renderToString(h('html', null, h('head'), h('body', null, h(CreatePage))))
  const head = html.slice(0, html.indexOf('</head>'))

  it('has its own title, description and address, once each and in <head>', () => {
    expect(head).toContain('<title>Create your bracket — Rankworld</title>')
    expect(head).toMatch(/<meta name="description" content="Create a bracket tournament for any list\. [^"]+"/)
    expect(head).toContain('<link rel="canonical" href="https://rankworld.net/create"/>')
    expect(head).toContain('<meta property="og:url" content="https://rankworld.net/create"/>')
    for (const re of [/<title>/g, /name="description"/g, /rel="canonical"/g, /property="og:title"/g]) expect(count(html, re)).toBe(1)
  })

  it('is not also described by the layout, which would send everything twice', () => {
    const shared = read('app/layout.tsx').match(/export const metadata[\s\S]*?\n\}\n/)?.[0] ?? ''
    expect(shared).toContain('metadataBase')
    expect(shared).not.toMatch(/^\s*(title|description|alternates|url):/m)
  })
})

it('the homepage still names its own address', () => {
  expect(read('app/page.tsx')).toContain("alternates: { canonical: '/' }")
})

describe('icon', () => {
  const svg = read('public/icon.svg')

  it('is linked from every page', () => {
    expect(read('app/layout.tsx')).toContain('<link rel="icon" href="/icon.svg" type="image/svg+xml" />')
  })

  it('uses the accent blue and is a file browsers accept', () => {
    const accent = read('app/globals.css').match(/--accent: (#[0-9a-f]{6});/)?.[1]
    expect(svg).toContain(`fill="${accent}"`)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    // Two dashes inside a comment make the whole file unreadable.
    for (const [, words] of svg.matchAll(/<!--([\s\S]*?)-->/g)) expect(words).not.toContain('--')
  })
})
