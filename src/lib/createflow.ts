// Sends the Create form once. Kept apart from React so it can be tested.
const AGAIN = 'press Create again when the check below is done'

/** What to tell the visitor. The status is what the server answered. */
function problem(status: number, error: string | undefined): string {
  if ((status === 400 || status === 422) && error) return `${error.replace(/\.$/, '')}. Go back to fix it, then ${AGAIN}.`
  if (status === 403) return `The human check didn’t go through. Please ${AGAIN}.`
  if (status === 413) return `That is too much text to save. Go back to shorten it, then ${AGAIN}.`
  if (status === 429) return `Too many tries at once. Wait a minute, then ${AGAIN}.`
  // No answer, or one from in between: the save may have gone through.
  if (status === 0 || status >= 502) return `We can’t tell if that saved. Open Browse in a new tab to check. If it isn’t there, ${AGAIN}.`
  return `That didn’t save. In a moment, ${AGAIN}.`
}

/**
 * Returns the new bracket's share token. A check's answer is good for one save, so after any
 * failure it is dropped and the widget gives a new one. It throws what to tell the visitor.
 */
export async function sendCreate(
  form: { title: string; category: string; size: number; items: string[]; turnstileToken: string | null },
  dropCheck: () => void,
  fetchFn: typeof fetch,
): Promise<string> {
  const fail = (message: string) => {
    dropCheck()
    return new Error(`${message} What you typed is still here.`)
  }
  let res: Response
  try {
    res = await fetchFn('/api/brackets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
  } catch {
    throw fail(problem(0, undefined))
  }
  const body = await res.json().catch(() => null) as { error?: string; shareToken?: string } | null
  if (!res.ok) throw fail(problem(res.status, body?.error))
  // The bracket was taken, so trying again blind could make a second one.
  if (!body?.shareToken) throw fail('Your bracket may have saved. Look in Browse in a new tab before you press Create again.')
  return body.shareToken
}
