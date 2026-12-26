import type { BracketSummary } from '@/lib/types'

export const CATEGORIES = ['Movies', 'Music', 'Sports', 'Food', 'TV', 'Games', 'Books', 'Other']

export function parseCategory(raw: unknown): string | null {
  return typeof raw === 'string' && CATEGORIES.includes(raw) ? raw : null
}

// Category text comes from whoever created a bracket, so only names on the list
// above are ever offered as filters.
export async function listBrowseBrackets(db: D1Database, category: string | null) {
  const columns = 'SELECT id, title, category, size, share_token, created_at FROM brackets'
  const list = category
    ? db.prepare(`${columns} WHERE is_public = 1 AND category = ? ORDER BY created_at DESC LIMIT 20`).bind(category)
    : db.prepare(`${columns} WHERE is_public = 1 ORDER BY created_at DESC LIMIT 20`)
  const [rows, used] = await Promise.all([
    list.all(),
    db.prepare('SELECT DISTINCT category FROM brackets WHERE is_public = 1').all(),
  ])
  const present = new Set((used.results as { category: string }[]).map(r => r.category))
  return {
    brackets: rows.results as unknown as BracketSummary[],
    categories: CATEGORIES.filter(c => present.has(c)),
  }
}
