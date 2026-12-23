import { afterEach, expect, it, vi } from 'vitest'
import { clearAllDrafts, clearDraft, draftKey, pruneDrafts, readDraft, writeDraft } from './drafts'

afterEach(() => {
  vi.restoreAllMocks()
  sessionStorage.clear()
})

it('stores only the given changes with the save time, under the user and application key', () => {
  writeDraft('u1', 'a1', { savedAt: '2026-12-23T06:49:00.000Z', changes: { notes: 'Typed' } })

  expect(draftKey('u1', 'a1')).toBe('jobtrack.draft.u1.a1')
  expect(JSON.parse(sessionStorage.getItem('jobtrack.draft.u1.a1')!)).toEqual({
    savedAt: '2026-12-23T06:49:00.000Z',
    changes: { notes: 'Typed' },
  })
  expect(readDraft('u1', 'a1')?.changes).toEqual({ notes: 'Typed' })
  expect(readDraft('u1', 'other')).toBeNull()

  clearDraft('u1', 'a1')
  expect(readDraft('u1', 'a1')).toBeNull()
})

it('reads broken JSON as no draft, and removes it', () => {
  sessionStorage.setItem('jobtrack.draft.u1.a1', '{not json')
  expect(readDraft('u1', 'a1')).toBeNull()
  expect(sessionStorage.getItem('jobtrack.draft.u1.a1')).toBeNull()
})

it("prunes other users' drafts and keeps this user's", () => {
  const draft = { savedAt: '2026-12-23T06:49:00.000Z', changes: { notes: 'x' } }
  writeDraft('ann', 'a1', draft)
  writeDraft('bob', 'a1', draft)
  writeDraft('bob', 'a2', draft)
  sessionStorage.setItem('unrelated', 'kept')

  pruneDrafts('ann')

  expect(Object.keys(sessionStorage).sort()).toEqual(['jobtrack.draft.ann.a1', 'unrelated'])

  clearAllDrafts()
  expect(Object.keys(sessionStorage)).toEqual(['unrelated'])
})

it('stays silent and reads nothing when storage throws', () => {
  const full = () => {
    throw new DOMException('full', 'QuotaExceededError')
  }
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(full)
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(full)
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(full)
  vi.spyOn(Storage.prototype, 'key').mockImplementation(full)

  const draft = { savedAt: '2026-12-23T06:49:00.000Z', changes: { notes: 'x' } }
  expect(() => writeDraft('u1', 'a1', draft)).not.toThrow()
  expect(readDraft('u1', 'a1')).toBeNull()
  expect(() => clearDraft('u1', 'a1')).not.toThrow()
  expect(() => pruneDrafts('u1')).not.toThrow()
  expect(() => clearAllDrafts()).not.toThrow()
})
