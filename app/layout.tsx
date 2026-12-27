import type { Metadata } from 'next'
import './globals.css'
import { OG_IMAGE, SITE_URL } from '@/lib/site'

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
    images: [OG_IMAGE],
  },
  twitter: { card: 'summary_large_image' },
}

const DEPLOY_SHA = process.env.NEXT_PUBLIC_DEPLOY_SHA ?? 'dev'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="x-deploy-sha" content={DEPLOY_SHA} />
      </head>
      <body>{children}</body>
    </html>
  )
}
