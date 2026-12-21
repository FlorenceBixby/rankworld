export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

export interface ShareDeps {
  share?: (data: { title: string; url: string }) => Promise<void>
  writeText?: (text: string) => Promise<void>
}

/** Open the device share sheet when one is given, otherwise copy the link. */
export async function shareLink(deps: ShareDeps, title: string, url: string): Promise<ShareResult> {
  if (deps.share) {
    try {
      await deps.share({ title, url })
      return 'shared'
    } catch (e) {
      // Closing the share sheet is a choice, not an error: leave the clipboard alone.
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
    }
  }
  if (!deps.writeText) return 'failed'
  try {
    await deps.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
