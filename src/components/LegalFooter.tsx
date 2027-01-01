/** Privacy and terms, at the foot of the pages that have no footer of their own. */
export default function LegalFooter() {
  return (
    <footer style={{ borderTop: '1px solid var(--border)', padding: '24px 32px' }}>
      {/* Plain links: these two are files in public/, not pages of the app. */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 24 }}>
        <a href="/privacy" className="footer-link">Privacy</a>
        <a href="/terms" className="footer-link">Terms</a>
      </div>
    </footer>
  )
}
