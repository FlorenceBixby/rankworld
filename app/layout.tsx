import type { Metadata } from 'next'
import './globals.css'
import { OG_IMAGE, SITE_URL } from '@/lib/site'

export const runtime = 'edge'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Title, description and canonical address are each page's own; a default here would point
  // a page that forgets them at the homepage.
  openGraph: {
    siteName: 'Rankworld',
    type: 'website',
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
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      </head>
      <body>{children}</body>
    </html>
  )
}
