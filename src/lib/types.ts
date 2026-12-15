export interface Team {
  id: string
  name: string
  seed: number
}

export interface Match {
  id: string
  top: Team | null
  bottom: Team | null
  winner: Team | null
}

export type BracketSize = 8 | 16 | 32 | 64

export interface BracketData {
  id: string
  title: string
  category: string
  size: BracketSize
  createdAt: string
  // For 8-team: 2 rounds each side + finals
  // For 16-team: 3 rounds each side + finals
  // For 32-team: 4 rounds each side + finals
  // For 64-team: 5 rounds each side + finals
  // rounds = log2(size) - 1; each side has half
  left: Match[][]
  right: Match[][]
  finals: Match
  champion: Team | null
}

export interface BracketRow {
  id: string
  owner_session: string
  title: string
  category: string
  size: number
  data: string
  is_public: number
  share_token: string
  created_at: number
  updated_at: number
}

export interface BracketSummary {
  id: string
  title: string
  category: string
  size: number
  share_token: string
  created_at: number
}

// D1Database is a Cloudflare runtime type; use `any` here to stay type-safe in Next.js build
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface Env {
  DB: any
  TURNSTILE_SECRET_KEY?: string
}
