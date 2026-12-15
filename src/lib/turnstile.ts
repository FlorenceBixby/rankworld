export async function verifyTurnstile(token: string | undefined, secretKey: string | undefined, ip: string): Promise<boolean> {
  // Skip verification in dev (no secret key) or if token missing
  if (!secretKey) return true
  if (!token) return false

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: secretKey, response: token, remoteip: ip }),
  })
  if (!res.ok) return false
  const data = await res.json() as { success: boolean }
  return data.success === true
}
