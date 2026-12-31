import { describe, it, expect } from 'vitest'
import { createBracket } from '@/lib/bracket'
import { cardAlt, cardOf, cardPath, cardVersion } from '@/lib/ogcard'

const items = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']
const data = createBracket('Best Pizza', 'Food', 8, items)
const row = (over: object = {}) => ({ data: JSON.stringify(data), is_public: 1, ...over })

describe('cardOf', () => {
  it('takes the title, category, size and entries of a public bracket', () => {
    const card = cardOf(row())!
    expect(card).toMatchObject({ title: 'Best Pizza', category: 'Food', size: 8 })
    expect([...card.entries].sort()).toEqual([...items].sort())
  })
  it.each([
    ['hidden', row({ is_public: 0 })], ['unknown', null], ['undefined', undefined],
    ['corrupt', row({ data: '{broken' })], ['null data', row({ data: 'null' })], ['no title', row({ data: '{}' })],
  ])('has none for a bracket that is %s', (_name, r) => expect(cardOf(r as never)).toBeNull())
  it('stays small and survives odd values', () => {
    const odd = { ...data, title: 'x'.repeat(5000), category: 7, left: [[{ top: { name: 9, seed: 1 }, bottom: null }]], right: [] }
    expect(cardOf(row({ data: JSON.stringify(odd) }))).toEqual({ title: 'x'.repeat(160), category: '', size: 8, entries: [] })
  })
})

describe('the address of the picture', () => {
  const card = cardOf(row())!
  it('is the share token and a version', () => expect(cardPath('UwbyO9ZqOH', card)).toMatch(/^\/og\/UwbyO9ZqOH\/[0-9a-f]{14}\.png$/))
  it('changes with everything on the picture', () => {
    const versions = [card, { ...card, title: 'Best Pizzas' }, { ...card, category: 'TV' }, { ...card, size: 16 }, { ...card, entries: ['One'] }].map(cardVersion)
    expect(new Set(versions).size).toBe(versions.length)
  })
  it('does not change when picks do', () => {
    const picked = { ...data, champion: { id: 'x', name: 'One', seed: 1 } }
    expect(cardPath('UwbyO9ZqOH', cardOf(row({ data: JSON.stringify(picked) }))!)).toBe(cardPath('UwbyO9ZqOH', card))
  })
  it('describes the picture in words', () => {
    expect(cardAlt(card)).toBe('Best Pizza: Food bracket with 8 teams on Rankworld')
    expect(cardAlt({ ...card, category: '' })).toBe('Best Pizza: bracket with 8 teams on Rankworld')
  })
})
