/**
 * The one error type every API call throws. It mirrors the API's error body (spec §8.2):
 *   { "error": { "code": "validation_error", "message": "...", "fields": { "email": ["..."] } } }
 *
 * UI code branches on `code` (stable, machine-readable) and shows `message` or `fields`.
 * Two codes come from the client itself, not the server:
 *   - 'network_error' (status 0): the request never got a response.
 *   - 'http_error': the server answered with something that isn't the §8.2 shape.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string[]>

  // Fields are assigned by hand: `erasableSyntaxOnly` rules out `constructor(readonly status…)`.
  constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}
