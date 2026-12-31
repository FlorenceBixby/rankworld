// Where each match of a bracket stands. One spacing for every round: a match is level with the middle
// of the two it comes from, and the final with the last match of each side.
export const SLOT_H = 44
/** Between the two entries of one match. */
export const SLOT_GAP = 4
/** Between two matches of the first round, clearly more than inside one. */
export const PAIR_GAP = 16
export const MATCH_H = SLOT_H * 2 + SLOT_GAP

const PITCH = MATCH_H + PAIR_GAP

/** How far a match's top is below its column's. */
export function matchTop(round: number, matchIdx: number): number {
  return PITCH * ((2 ** round - 1) / 2 + matchIdx * 2 ** round)
}
/** How tall one side is, from its first entry to its last. `rounds` counts one side's rounds. */
export function columnHeight(rounds: number): number {
  return PITCH * 2 ** (rounds - 1) - PAIR_GAP
}
/** How far the middle of the final is below the top of the first round. */
export function finalCentre(rounds: number): number {
  return columnHeight(rounds) / 2
}
