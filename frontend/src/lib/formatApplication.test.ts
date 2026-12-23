import { expect, it } from 'vitest'
import { formatSalary, httpUrlOrNull, needsFolding } from './formatApplication'

it('formats salary ranges', () => {
  expect(formatSalary(6000, 8000)).toBe('RM 6,000 – 8,000 / month')
  expect(formatSalary(6000, null)).toBe('From RM 6,000 / month')
  expect(formatSalary(null, 8000)).toBe('Up to RM 8,000 / month')
  expect(formatSalary(null, null)).toBeNull()
  expect(formatSalary(0, 0)).toBe('RM 0 / month') // 0 is a real value, and one value reads once
})

it('only accepts http and https links', () => {
  expect(httpUrlOrNull('javascript:alert(1)')).toBeNull()
  expect(httpUrlOrNull('grab.com')).toBeNull()
  expect(httpUrlOrNull(null)).toBeNull()
  expect(httpUrlOrNull('https://x.io')).toBe('https://x.io')
  expect(httpUrlOrNull('HTTP://x.io/a?b=1')).toBe('HTTP://x.io/a?b=1')
})

it('folds text over 600 characters or over 8 lines, and nothing else', () => {
  expect(needsFolding('a'.repeat(601))).toBe(true)
  expect(needsFolding('a'.repeat(600))).toBe(false)
  expect(needsFolding(Array(9).fill('line').join('\n'))).toBe(true)
  expect(needsFolding(Array(8).fill('line').join('\n'))).toBe(false)
  expect(needsFolding(Array(9).fill('line').join('\r\n'))).toBe(true)
})
