/**
 * After a keyboard pick the focused slot (and its opponent) stop being
 * pickable. Returns the index in the new list of pickable slots to focus:
 * the slot that now sits where the picked one was, else the last one, else -1.
 */
export function nextFocusIndex(prevIndex: number, count: number): number {
  if (count <= 0 || prevIndex < 0) return -1
  return Math.min(prevIndex, count - 1)
}
