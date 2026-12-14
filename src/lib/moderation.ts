// Simple profanity/spam filter for bracket titles and items.
// DECISION #12 (DEFAULTED): static word list, no external API.
// Upgrade path: replace with an ML classifier if false-positive rate becomes a problem.

// Common slurs and hate speech terms. Intentionally not spelling them out in comments.
const BLOCKED_PATTERNS = [
  /\bn[i1!][g9][g9][ae3][r]/i,
  /\bf[a@][g9][g9][o0][t7]/i,
  /\bsp[i1][c][k]/i,
  /\bch[i1][n][k]/i,
  /\bk[i1][k][e3]/i,
  /\bw[e3][t7]b[a@][c][k]/i,
  /\bc[u][n][t7]/i,
  // Spam patterns
  /\b(buy now|click here|free money|make money fast|work from home)\b/i,
  /https?:\/\//i, // no URLs in titles/items
]

export function isClean(text: string): boolean {
  return !BLOCKED_PATTERNS.some(re => re.test(text))
}

export function moderateItems(texts: string[]): { ok: boolean; reason?: string } {
  for (const text of texts) {
    if (!isClean(text)) return { ok: false, reason: 'Content violates community guidelines' }
  }
  return { ok: true }
}
