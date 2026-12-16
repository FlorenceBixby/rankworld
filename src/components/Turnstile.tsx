'use client'
import { useEffect, useRef } from 'react'

const SITEKEY = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY ?? '0x4AAAAAAGw7vf3QIxHthGBj'
// Use env var directly so Next.js inlines the literal at build time,
// enabling webpack dead-code elimination of the bypass branch in prod.
const IS_TEST = (process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY ?? '0x4AAAAAAGw7vf3QIxHthGBj').startsWith('1x')

interface Props {
  onVerify: (token: string) => void
  onExpire?: () => void
  /** Test-key builds only: supply the test token on mount instead of waiting for the bypass click. */
  autoTest?: boolean
}

export default function Turnstile({ onVerify, onExpire, autoTest }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)

  useEffect(() => {
    if (IS_TEST) { // test key: bypass button handles this, unless autoTest
      if (autoTest) onVerify('1x00000000000000000000BB')
      return
    }

    const render = () => {
      if (!ref.current || widgetId.current) return
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cf = (window as any).turnstile
      if (!cf) return
      widgetId.current = cf.render(ref.current, {
        sitekey: SITEKEY,
        callback: onVerify,
        'expired-callback': () => {
          widgetId.current = null
          onExpire?.()
        },
      })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any).turnstile) {
      render()
    } else {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
      script.async = true
      script.defer = true
      script.onload = render
      document.head.appendChild(script)
    }

    return () => {
      if (widgetId.current) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(window as any).turnstile?.remove(widgetId.current)
        widgetId.current = null
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (IS_TEST) {
    // Headless-friendly bypass: clicking this button injects the CF test token.
    // Only rendered when NEXT_PUBLIC_TURNSTILE_SITEKEY starts with "1x" (preview only).
    return (
      <button
        type="button"
        data-testid="turnstile-bypass"
        onClick={() => onVerify('1x00000000000000000000BB')}
        style={{ display: 'none' }}
        aria-hidden="true"
      />
    )
  }

  return <div ref={ref} />
}
