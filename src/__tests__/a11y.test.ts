import { describe, it, expect, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { readFileSync } from 'fs'
import path from 'path'
import { advanceTeam, createBracket, matchupLabel, nextMatchup } from '@/lib/bracket'
import BracketView from '@/components/BracketView'
import ChampionPanel from '@/components/ChampionPanel'
import CreatePage from '../../app/create/page'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))

const read = (file: string) => readFileSync(path.join(__dirname, '../..', file), 'utf8')
const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
const fresh = createBracket('Letters', 'Other', 8, names)
type Pick = ['left' | 'right' | 'finals', number, number, 'top' | 'bottom']
const play = (picks: Pick[]) => picks.reduce((b, [side, r, m, slot]) => {
  const match = side === 'finals' ? b.finals : b[side][r][m]
  return advanceTeam(b, side, r, m, match[slot]!)
}, fresh)

describe('a matchup in words', () => {
  it('names both teams while open, and who won once decided', () => {
    expect(matchupLabel(fresh.left[0][0])).toBe('A vs B')
    expect(matchupLabel(play([['left', 0, 0, 'top']]).left[0][0])).toBe('A over B')
    expect(matchupLabel(play([['left', 0, 0, 'bottom']]).left[0][0])).toBe('B over A')
  })
  it('says nothing until both teams are known', () => {
    expect(matchupLabel(fresh.finals)).toBeUndefined()
    expect(matchupLabel(play([['left', 0, 0, 'top']]).left[1][0])).toBeUndefined()
  })
})

describe('the matchup named after a pick', () => {
  const one = play([['left', 0, 0, 'top']])
  const two = play([['left', 0, 0, 'top'], ['left', 0, 1, 'top']])
  it('is the next one on the page', () => expect(nextMatchup(fresh, one)).toBe('Quarterfinals: C vs D'))
  it('is the one the pick opened, if it opened one', () => expect(nextMatchup(one, two)).toBe('Semifinals: A vs C'))
  it('goes back to an earlier one when nothing after it is open', () => {
    const last = play([['right', 0, 1, 'top']])
    expect(nextMatchup(fresh, last)).toBe('Quarterfinals: A vs B')
  })
  it('reaches the championship, and is empty once there is a champion', () => {
    const semis: Pick[] = [['left', 0, 0, 'top'], ['left', 0, 1, 'top'], ['right', 0, 0, 'top'], ['right', 0, 1, 'top'], ['left', 1, 0, 'top']]
    const before = play(semis), final = play([...semis, ['right', 1, 0, 'top']])
    expect(nextMatchup(before, final)).toBe('Championship: A vs E')
    expect(nextMatchup(final, play([...semis, ['right', 1, 0, 'top'], ['finals', 0, 0, 'top']]))).toBe('')
  })
})

describe('bracket page', () => {
  it('groups each matchup under its round, so focus on a slot says who it is against', () => {
    const html = render(h(BracketView, { bracket: play([['left', 0, 0, 'top']]), onPick: () => {} }))
    for (const label of ['Quarterfinals', 'Semifinals', 'Championship', 'A over B', 'C vs D']) expect(html).toContain(`role="group" aria-label="${label}"`)
    expect(html).toMatch(/role="status" class="sr-only" data-testid="next-matchup"/)
  })
  it('names the champion around the button that gets focus after the last pick', () => {
    expect(render(h(ChampionPanel, { champion: 'Rocky', copied: false, onShare: () => {} }))).toContain('role="group" aria-label="Champion: Rocky"')
  })
  it('animates only in CSS, and only for visitors who allow motion', () => {
    for (const f of ['BracketPageClient', 'BracketView']) expect(read(`src/components/${f}.tsx`)).not.toContain('framer-motion')
    const css = read('app/globals.css')
    const allowed = css.match(/@media \(prefers-reduced-motion: no-preference\) \{\n[\s\S]*?\n\}/)?.[0] ?? ''
    for (const rule of [/\.champion-in \{ animation:/g, /\.bracket-progress \{ transition:/g]) {
      expect(allowed).toMatch(new RegExp(rule.source))
      expect([...css.matchAll(rule)]).toHaveLength(1)
    }
  })
})

describe('create page', () => {
  const html = render(h(CreatePage))
  it('ties each label to its field or its buttons', () => {
    expect(html).toContain('<label for="bracket-title"')
    expect(html).toMatch(/<input[^>]*id="bracket-title"/)
    for (const id of ['size-label', 'category-label']) {
      expect(html).toContain(`id="${id}"`)
      expect(html).toContain(`role="group" aria-labelledby="${id}"`)
    }
  })
  it('says which size and category are chosen', () => {
    expect([...html.matchAll(/aria-pressed="true"/g)]).toHaveLength(2)
  })
  it('gives every step a heading that can take focus, inside main', () => {
    const src = read('app/create/page.tsx')
    expect([...src.matchAll(/<h1 tabIndex=\{-1\}/g)]).toHaveLength([...src.matchAll(/<h1/g)].length)
    expect(html).toContain('<main')
  })
  it('reads an error out', () => expect(read('app/create/page.tsx')).toContain('<div role="alert"'))
})
