// Shown once a bracket has a champion, so the last pick leads somewhere.
// Plain links: no new Next.js imports, so this file moves to React Router as is.
const action = {
  display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '6px 14px',
  border: '1px solid var(--border2)', borderRadius: 4, background: 'var(--surface)',
  color: 'var(--text)', fontSize: 13, fontWeight: 500, textDecoration: 'none', cursor: 'pointer',
} as const

export default function ChampionPanel({ champion, copied, onShare }: {
  champion: string
  copied: boolean
  onShare: () => void
}) {
  return (
    <div data-testid="champion-panel" role="group" aria-label={`Champion: ${champion}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <div
        style={{
          minWidth: 0, overflowWrap: 'anywhere',
          padding: '8px 16px', background: 'var(--accent-dim)', border: '1px solid var(--accent)',
          borderRadius: 4, fontSize: 14, fontWeight: 700, color: 'var(--accent)',
        }}
      >{`🏆 Champion: ${champion}`}</div>
      <button type="button" className="tap" onClick={onShare} style={{ ...action, background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }}>
        {copied ? '✓ Copied' : 'Share result'}
      </button>
      <a href="/browse" className="tap" style={action}>More brackets</a>
      <a href="/create" className="tap" style={action}>Make your own</a>
    </div>
  )
}
