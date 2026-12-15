'use client'
import { useEffect, useRef } from 'react'

const SITEKEY = '0x4AAAAAAGw7vf3QIxHthGBj'

interface Props {
  onVerify: (token: string) => void
  onExpire?: () => void
}

export default function Turnstile({ onVerify, onExpire }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)

  useEffect(() => {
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

  return <div ref={ref} />
}
