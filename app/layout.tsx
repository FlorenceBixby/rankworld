import type { Metadata } from 'next'
import './globals.css'
import { SITE_URL } from '@/lib/site'

export const runtime = 'edge'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Rankworld — Rank anything. Settle everything.',
  description: 'Create bracket tournaments for anything. Share them. See what wins.',
  alternates: { canonical: '/' },
  openGraph: {
    siteName: 'Rankworld',
    type: 'website',
    url: SITE_URL,
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
