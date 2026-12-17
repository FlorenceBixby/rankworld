import { it, expect } from 'vitest'

// Deliberately failing. Proves a failing check keeps a commit off rankworld.net.
// Removed straight after the test.
it('gate proof: this failure must block the release', () => {
  expect('blocked').toBe('released')
})
