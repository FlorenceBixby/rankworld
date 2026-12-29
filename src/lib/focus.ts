// After a keyboard pick the picked match's two slots stop being focusable,
// so focus would fall back to <body>. Choose where it should go instead:
// the first slot that followed the picked match and is still pickable,
// otherwise the first pickable slot anywhere, otherwise nothing.
export function nextFocusTarget<T>(following: T[], allPickable: T[], stillPickable: (t: T) => boolean): T | undefined {
  return following.find(stillPickable) ?? allPickable[0]
}

/**
 * What to do about a keyboard pick's pending focus move when the bracket changes. While the pressed
 * slot can still be picked, the pick has not landed yet (the change came from somewhere else).
 */
export function settlePending<T>(pending: { el: T; at: number }, pickable: T[], now: number): 'wait' | 'drop' | 'move' {
  if (now - pending.at > 30000) return 'drop'
  return pickable.includes(pending.el) ? 'wait' : 'move'
}
