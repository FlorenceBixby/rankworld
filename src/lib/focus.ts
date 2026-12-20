// After a keyboard pick the picked match's two slots stop being focusable,
// so focus would fall back to <body>. Choose where it should go instead:
// the first slot that followed the picked match and is still pickable,
// otherwise the first pickable slot anywhere, otherwise nothing.
export function nextFocusTarget<T>(following: T[], allPickable: T[], stillPickable: (t: T) => boolean): T | undefined {
  return following.find(stillPickable) ?? allPickable[0]
}
