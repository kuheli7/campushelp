import { expect, it } from 'vitest'
import { searchNotes, SAMPLES } from './shelf'

it('finds notes by related words, by course, and admits when there are none', () => {
  expect(searchNotes(SAMPLES, 'base case').map((n) => n.id)).toEqual(['n2'])
  expect(searchNotes(SAMPLES, 'databases').map((n) => n.id)).toEqual(['n1', 'n3'])
  expect(searchNotes(SAMPLES, 'elasticity')).toEqual([])
})
