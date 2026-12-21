import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { ApiError } from '@/api/errors'
import { applyApiErrors } from './forms'

function renderForm() {
  return renderHook(() => useForm<{ email: string }>())
}

it('puts a 422 field error under its input and returns null', () => {
  const { result } = renderForm()
  const error = new ApiError(422, 'validation_error', 'Invalid.', {
    email: ['The email has already been taken.'],
  })

  let message: string | null = 'unset'
  act(() => {
    message = applyApiErrors(result.current, error, ['email'])
  })

  expect(message).toBeNull()
  expect(result.current.getFieldState('email').error?.message).toBe(
    'The email has already been taken.',
  )
})

it("returns the message for a 422 whose fields aren't on the form", () => {
  const { result } = renderForm()
  const error = new ApiError(422, 'validation_error', 'The token is invalid.', {
    token: ['The token is invalid.'],
  })

  expect(applyApiErrors(result.current, error, ['email'])).toBe('The token is invalid.')
})

it.each([
  [
    new ApiError(401, 'invalid_credentials', 'These credentials are incorrect.'),
    'Wrong email or password.',
  ],
  [
    new ApiError(429, 'too_many_requests', 'Too Many Attempts.'),
    'Too many attempts. Please wait a minute and try again.',
  ],
  [
    new ApiError(
      0,
      'network_error',
      "Can't reach the server. Check your connection and try again.",
    ),
    "Can't reach the server. Check your connection and try again.",
  ],
  [new ApiError(500, 'server_error', 'Server Error'), 'Server Error'],
  [new Error('boom'), 'Something went wrong. Please try again.'],
])('maps %s to a form-level message', (error, expected) => {
  const { result } = renderForm()

  expect(applyApiErrors(result.current, error, ['email'])).toBe(expected)
})
