'use client'
import { useEffect, useRef } from 'react'

const SITEKEY = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY ?? '0x4AAAAAAGw7vf3QIxHthGBj'
// Use env var directly so Next.js inlines the literal at build time,
// enabling webpack dead-code elimination of the bypass branch in prod.
const IS_TEST = (process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY ?? '0x4AAAAAAGw7vf3QIxHthGBj').startsWith('1x')
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js'

interface Props {
  onVerify: (token: string) => void
  onExpire?: () => void
  /** Called when the widget could not load or could not verify this browser. */
  onError?: () => void
  /** Test-key builds only: supply the test token on mount instead of waiting for the bypass click. */
  autoTest?: boolean
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TurnstileApi = { render: (el: HTMLElement, opts: Record<string, unknown>) => string; remove: (id: string) => void }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = (): TurnstileApi | undefined => (window as any).turnstile

export default function Turnstile({ onVerify, onExpire, onError, autoTest }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)

  useEffect(() => {
    if (IS_TEST) { // test key: bypass button handles this, unless autoTest
      if (autoTest) onVerify('1x00000000000000000000BB')
      return
    }
    let cancelled = false

    const render = () => {
      const cf = api()
      if (cancelled || !ref.current || widgetId.current || !cf) return
      try {
        widgetId.current = cf.render(ref.current, {
          sitekey: SITEKEY,
          callback: onVerify,
          'expired-callback': () => { widgetId.current = null; onExpire?.() },
          // Browser could not be verified, the challenge timed out, or the browser is unsupported.
          'error-callback': () => { onError?.(); return true },
          'timeout-callback': () => { onError?.() },
          'unsupported-callback': () => { onError?.() },
        })
      } catch { onError?.() }
    }

    if (api()) {
      render()
    } else {
      // Drop a failed script tag so a retry can add a fresh one.
      document.querySelectorAll(`script[src="${SCRIPT_SRC}"][data-failed]`).forEach(n => n.remove())
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`)
      if (!script) {
        script = document.createElement('script')
        script.src = SCRIPT_SRC
        script.async = true
        script.defer = true
        script.onerror = () => { script?.setAttribute('data-failed', '1'); window.dispatchEvent(new Event('rw-turnstile-failed')) }
        document.head.appendChild(script)
      }
      script.addEventListener('load', render)
      const failed = () => onError?.()
      window.addEventListener('rw-turnstile-failed', failed)
      return () => {
        cancelled = true
        script?.removeEventListener('load', render)
        window.removeEventListener('rw-turnstile-failed', failed)
        if (widgetId.current) { api()?.remove(widgetId.current); widgetId.current = null }
      }
    }

    return () => {
      cancelled = true
      if (widgetId.current) { api()?.remove(widgetId.current); widgetId.current = null }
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
