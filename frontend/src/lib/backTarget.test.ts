import { expect, it } from 'vitest'
import { backTarget, fromHere } from './backTarget'

it('returns to the table with its filters', () => {
  const state = fromHere({ pathname: '/applications', search: '?view=table&status=Offer&page=2' })
  expect(backTarget(state)).toEqual({
    to: '/applications?view=table&status=Offer&page=2',
    label: '← Back to table',
  })
})

it('returns to the board', () => {
  expect(backTarget(fromHere({ pathname: '/applications', search: '' }))).toEqual({
    to: '/applications',
    label: '← Back to board',
  })
})

it('falls back to the board without a from, or with a malformed one', () => {
  const board = { to: '/applications', label: '← Back to board' }
  expect(backTarget(undefined)).toEqual(board)
  expect(backTarget(null)).toEqual(board)
  expect(backTarget({})).toEqual(board)
  expect(backTarget({ from: 3 })).toEqual(board)
  expect(backTarget({ from: { pathname: 'https://evil.example', search: '' } })).toEqual(board)
  expect(backTarget({ from: { pathname: '//evil.example', search: '' } })).toEqual(board)
})
