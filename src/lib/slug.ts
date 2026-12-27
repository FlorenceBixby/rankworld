// Readable bracket addresses: /b/<title-slug>-<share token>. The token alone still finds the
// bracket, so old links keep working and no database column is needed.

/** Length of a share token (see POST /api/brackets). Tokens may contain "-" and "_". */
const TOKEN_LENGTH = 10
const MAX_SLUG = 60

export function slugify(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/, '')
}

export function bracketPath(title: string, shareToken: string): string {
  const slug = slugify(title)
  return slug ? `/b/${slug}-${shareToken}` : `/b/${shareToken}`
}

/** What may be the share token at the end of a slug address. Try the whole value first. */
export function tokenFromSlug(param: string): string | null {
  return param.length > TOKEN_LENGTH + 1 && param[param.length - TOKEN_LENGTH - 1] === '-'
    ? param.slice(-TOKEN_LENGTH)
    : null
}
