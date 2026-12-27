import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseCategory, listBrowseBrackets } from '@/lib/categories'
import CategoryFilter from '@/components/CategoryFilter'

function fakeDb(categories: string[]) {
  const calls: { sql: string; args: unknown[] }[] = []
  const db = {
    prepare(sql: string) {
      let args: unknown[] = []
      const stmt = {
        bind(...a: unknown[]) { args = a; return stmt },
        async all() {
          calls.push({ sql, args })
          return { results: sql.includes('DISTINCT') ? categories.map(category => ({ category })) : [] }
        },
      }
      return stmt
    },
  }
  return { db: db as unknown as D1Database, calls }
}

describe('parseCategory', () => {
  it('accepts only known categories', () => {
    expect(parseCategory('Food')).toBe('Food')
    expect(parseCategory('food')).toBeNull()
    expect(parseCategory("x' OR 1=1 --")).toBeNull()
    expect(parseCategory(['Food', 'TV'])).toBeNull()
    expect(parseCategory(undefined)).toBeNull()
  })
})

describe('listBrowseBrackets', () => {
  it('filters by a bound parameter', async () => {
    const { db, calls } = fakeDb(['Food'])
    await listBrowseBrackets(db, 'Food')
    const list = calls.find(c => !c.sql.includes('DISTINCT'))!
    expect(list.sql).toContain('is_public = 1 AND category = ?')
    expect(list.args).toEqual(['Food'])
  })

  it('lists everything public when there is no filter', async () => {
    const { db, calls } = fakeDb([])
    await listBrowseBrackets(db, null)
    const list = calls.find(c => !c.sql.includes('DISTINCT'))!
    expect(list.sql).not.toContain('category = ?')
    expect(list.args).toEqual([])
  })

  it('offers only known categories that have brackets, in a fixed order', async () => {
    const { db } = fakeDb(['TV', 'something a user typed', 'Movies', ''])
    expect((await listBrowseBrackets(db, null)).categories).toEqual(['Movies', 'TV'])
  })
})

describe('CategoryFilter', () => {
  it('links each category and marks the current one', () => {
    const html = renderToStaticMarkup(createElement(CategoryFilter, { categories: ['Movies', 'Food'], current: 'Food' }))
    expect(html).toContain('href="/browse"')
    expect(html).toContain('href="/browse?category=Movies"')
    expect(html).toMatch(/aria-current="page"[^>]*>Food</)
    expect(html.match(/aria-current/g)).toHaveLength(1)
  })

  it('renders nothing when there is nothing to filter', () => {
    expect(renderToStaticMarkup(createElement(CategoryFilter, { categories: [], current: null }))).toBe('')
  })
})
