export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

export interface ShareDeps {
  share?: (data: { title: string; url: string; text?: string }) => Promise<void>
  writeText?: (text: string) => Promise<void>
}

export function championShareText(champion: string, title: string): string {
  // Neutral on purpose: a decided bracket can be opened by someone who picked nothing.
  return `“${title}” champion: ${champion}. Who would you pick?`
}

/** Open the device share sheet when one is given, otherwise copy the link (after `text`, if any). */
export async function shareLink(deps: ShareDeps, title: string, url: string, text?: string): Promise<ShareResult> {
  if (deps.share) {
    try {
      await deps.share(text ? { title, url, text } : { title, url })
      return 'shared'
    } catch (e) {
      // Closing the share sheet is a choice, not an error: leave the clipboard alone.
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
    }
  }
  if (!deps.writeText) return 'failed'
  try {
    await deps.writeText(text ? `${text} ${url}` : url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
