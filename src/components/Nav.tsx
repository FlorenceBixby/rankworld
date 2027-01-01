import Link from 'next/link'

export function Nav() {
  return (
    <nav aria-label="Main navigation" className="bar" style={{
      position: 'sticky', top: 0, zIndex: 50,
      background: 'rgba(250,250,250,0.85)', backdropFilter: 'blur(12px)',
      borderBottom: '1px solid var(--border)',
      padding: '0 32px', minHeight: 56,
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    }}>
      <Logo />
      {/* Moves to a second row only when the text is too big to fit beside the logo. */}
      <div style={{ display: 'flex', flex: '1 1 0', minWidth: 'min-content', justifyContent: 'flex-end', alignItems: 'center', gap: 16 }}>
        <Link href="/browse" className="tap"
          style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text2)', textDecoration: 'none', letterSpacing: '0.06em', textTransform: 'uppercase' }}
        >Browse</Link>
        <Link href="/create" className="tap"
          style={{ padding: '7px 18px', background: 'var(--accent)', color: '#fff', borderRadius: 4, fontSize: 12, fontWeight: 700, textDecoration: 'none', letterSpacing: '-0.01em' }}
        >
          Create bracket
        </Link>
      </div>
    </nav>
  )
}

export function Logo() {
  return (
    <Link href="/" className="tap" style={{ textDecoration: 'none' }}>
      <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--text)' }}>
        RANK<span style={{ color: 'var(--accent)' }}>WORLD</span>
      </span>
    </Link>
  )
}
