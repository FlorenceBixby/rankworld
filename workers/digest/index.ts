// Rankworld daily digest Worker
// Scheduled via Cloudflare Cron: 0 12 * * * (7 AM Central = 12 UTC)
// Uses MailChannels (free on Cloudflare Workers, no key needed)
// DECISION #13 (DEFAULTED): MailChannels over Resend (Resend excluded per project memory)

interface Env {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  DB: any
  DIGEST_TO: string // set via wrangler secret
}

export default {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async scheduled(_event: any, env: Env, _ctx: any) {
    await sendDigest(env)
  },

  // Also callable via HTTP for testing: GET /test-digest
  async fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname === '/test-digest') {
      await sendDigest(env)
      return new Response('Digest sent', { status: 200 })
    }
    return new Response('Rankworld Digest Worker', { status: 200 })
  },
}

async function sendDigest(env: Env) {
  const now = Math.floor(Date.now() / 1000)
  const yesterday = now - 86400

  // Stats
  const { total } = await env.DB.prepare('SELECT COUNT(*) as total FROM brackets WHERE is_public = 1').first() as { total: number }
  const { new_today } = await env.DB.prepare('SELECT COUNT(*) as new_today FROM brackets WHERE created_at > ?').bind(yesterday).first() as { new_today: number }
  const { reports_today } = await env.DB.prepare('SELECT COUNT(*) as reports_today FROM reports WHERE created_at > ?').bind(yesterday).first() as { reports_today: number }
  const { hidden } = await env.DB.prepare('SELECT COUNT(*) as hidden FROM brackets WHERE is_public = 0').first() as { hidden: number }

  // Needs-Burke items
  const needsBurke: string[] = []
  if (reports_today > 0) needsBurke.push(`${reports_today} new report(s) in the last 24h (${hidden} brackets hidden total)`)

  const subject = needsBurke.length > 0
    ? `Rankworld: needs you (${needsBurke.length})`
    : 'Rankworld: all clear'

  const body = `
${needsBurke.length > 0 ? `NEEDS YOU\n${needsBurke.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n` : ''}STATS (last 24h)
- New brackets: ${new_today}
- Total public: ${total}
- Reports today: ${reports_today}
- Hidden brackets: ${hidden}

---
Sent by Rankworld Digest Worker · ${new Date().toISOString()}
  `.trim()

  await fetch('https://api.mailchannels.net/tx/v1/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: env.DIGEST_TO }] }],
      from: { email: 'digest@rankworld.net', name: 'Rankworld Digest' },
      subject,
      content: [{ type: 'text/plain', value: body }],
    }),
  })
}
