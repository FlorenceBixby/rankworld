import { SITE_URL } from '@/lib/site'

interface Props {
  title: string
  description: string
  /** The page's own address, from the first slash. */
  path: string
}

// What a page says about itself, as plain React 19 tags: React puts them in <head> with the first
// HTML it sends, and this file moves to another framework as is. A page that uses it must not also
// name these in its metadata, or they appear twice.
export default function PageHead({ title, description, path }: Props) {
  const url = `${SITE_URL}${path}`
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
    </>
  )
}
