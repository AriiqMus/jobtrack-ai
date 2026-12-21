import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { ApiError } from '@/api/errors'

/**
 * Shows an API error on a form, the way the user should see it:
 *   - a 422 field error goes under its input (form.setError), if that input is on this form;
 *   - everything else becomes one message for the top of the form, which this returns.
 * Returns null when every problem was shown next to an input.
 *
 * `fieldNames` are the form's inputs, so a 422 about something the user can't edit (e.g. the
 * reset token) becomes a form-level message instead of disappearing.
 */
export function applyApiErrors<T extends FieldValues>(
  form: UseFormReturn<T>,
  error: unknown,
  fieldNames: readonly Path<T>[],
): string | null {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'

  if (error.status === 422 && error.fields) {
    const fields = error.fields
    const onForm = fieldNames.filter((name) => fields[name]?.length)
    onForm.forEach((name) => form.setError(name, { message: fields[name][0] }))

    const allShown = Object.keys(fields).every((name) => (onForm as string[]).includes(name))
    if (allShown) return null
    return error.message
  }

  if (error.code === 'invalid_credentials') return 'Wrong email or password.'
  if (error.status === 429) return 'Too many attempts. Please wait a minute and try again.'
  return error.message // includes the client's own network_error copy
}
