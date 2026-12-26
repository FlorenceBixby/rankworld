// Plain links, so filtering works without JavaScript and each view has its own URL.
export default function CategoryFilter({ categories, current }: { categories: string[]; current: string | null }) {
  if (categories.length === 0) return null
  const chips = [
    { label: 'All', href: '/browse', active: current === null },
    ...categories.map(c => ({ label: c, href: `/browse?category=${encodeURIComponent(c)}`, active: c === current })),
  ]
  return (
    <nav aria-label="Categories" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
      {chips.map(chip => (
        <a
          key={chip.label}
          href={chip.href}
          aria-current={chip.active ? 'page' : undefined}
          className="category-chip"
        >
          {chip.label}
        </a>
      ))}
    </nav>
  )
}
