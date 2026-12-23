import { describe, expect, it } from 'vitest'
import { isSource, isStatus, SOURCES, STATUS_STYLES, STATUSES } from './applicationStatus'

describe('application status helpers', () => {
  it('lists statuses and sources exactly as the API spells them', () => {
    expect(STATUSES).toEqual(['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn'])
    expect(SOURCES).toEqual(['LinkedIn', 'JobStreet', 'Company site', 'Referral', 'Other'])
  })

  it('has a style for every status', () => {
    STATUSES.forEach((status) => {
      expect(STATUS_STYLES[status].dot).toBeTruthy()
      expect(STATUS_STYLES[status].badge).toBeTruthy()
    })
  })

  it('recognises valid values only', () => {
    expect(isStatus('Offer')).toBe(true)
    expect(isStatus('offer')).toBe(false)
    expect(isStatus(undefined)).toBe(false)
    expect(isSource('Company site')).toBe(true)
    expect(isSource('linkedin')).toBe(false)
  })
})
