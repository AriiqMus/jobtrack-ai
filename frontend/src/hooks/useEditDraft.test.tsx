import { renderHook } from '@testing-library/react'
import { toFormValues, type ApplicationFormValues } from '@/lib/applicationForm'
import { makeDetail } from '@/test/fixtures'
import { useEditDraft } from './useEditDraft'

const KEY = 'jobtrack.draft.u1.a1'
const original = toFormValues(makeDetail({ notes: null, interview_at: '2099-01-05T02:00:00Z' }))

/** The hook over a mutable set of form values, as react-hook-form's getValues gives them. */
function setup(badInput = new Set<'date_applied' | 'interview_at'>()) {
  let values: ApplicationFormValues = { ...original }
  const hook = renderHook(() =>
    useEditDraft({
      userId: 'u1',
      applicationId: 'a1',
      original,
      getValues: () => values,
      badInputFields: () => badInput,
    }),
  )
  return {
    ...hook,
    type(changes: Partial<ApplicationFormValues>) {
      values = { ...values, ...changes }
    },
  }
}

const stored = () => JSON.parse(sessionStorage.getItem(KEY) ?? 'null')

afterEach(() => {
  vi.useRealTimers()
})

it('writes the changed fields 500 ms after the last change, not before', () => {
  vi.useFakeTimers()
  const { result, type } = setup()

  type({ notes: 'Hello' })
  result.current.scheduleWrite()
  vi.advanceTimersByTime(499)
  expect(stored()).toBeNull()

  vi.advanceTimersByTime(1)
  expect(stored().changes).toEqual({ notes: 'Hello' })
  expect(typeof stored().savedAt).toBe('string')
})

it('writes at once with writeNow, and clears the draft when nothing differs', () => {
  const { result, type } = setup()

  type({ notes: 'Hello' })
  result.current.writeNow()
  expect(stored().changes).toEqual({ notes: 'Hello' })

  type({ notes: original.notes })
  result.current.writeNow()
  expect(stored()).toBeNull()
})

it('leaves out a field whose input is half-typed', () => {
  const { result, type } = setup(new Set(['interview_at']))

  type({ notes: 'Hello', interview_at: '' })
  result.current.writeNow()

  expect(stored().changes).toEqual({ notes: 'Hello' })
})

it('discard cancels the pending write and clears the draft', () => {
  vi.useFakeTimers()
  const { result, type } = setup()
  type({ notes: 'Hello' })
  result.current.writeNow()

  type({ notes: 'Hello again' })
  result.current.scheduleWrite()
  result.current.discard()
  vi.advanceTimersByTime(1000)

  expect(stored()).toBeNull()
})

it('writes on unmount, unless markLeaving was called', () => {
  const first = setup()
  first.type({ notes: 'Unmounted' })
  first.unmount()
  expect(stored().changes).toEqual({ notes: 'Unmounted' })

  sessionStorage.clear()
  const second = setup()
  second.type({ notes: 'Leaving' })
  second.result.current.markLeaving()
  second.unmount()
  expect(stored()).toBeNull()
})
