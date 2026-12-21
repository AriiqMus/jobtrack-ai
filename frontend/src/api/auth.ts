// The auth endpoints from Feature 2, as typed functions. They only talk to the API:
// storing the token and updating the cached user is useAuth's job (src/hooks/useAuth.ts).
import { apiFetch } from './client'
import type { AuthResponse, MessageResponse, User } from './types'

/** Each login creates its own token on the server, named by device. This app is "web". */
const DEVICE_NAME = 'web'

export type LoginInput = { email: string; password: string }

export type RegisterInput = {
  full_name: string
  email: string
  password: string
  password_confirmation: string
}

export type ResetConfirmInput = {
  token: string
  email: string
  password: string
  password_confirmation: string
}

export function login(input: LoginInput): Promise<AuthResponse> {
  return apiFetch('/auth/login', { method: 'POST', body: { ...input, device_name: DEVICE_NAME } })
}

export function register(input: RegisterInput): Promise<AuthResponse> {
  return apiFetch('/auth/register', {
    method: 'POST',
    body: { ...input, device_name: DEVICE_NAME },
  })
}

/** GET /me wraps the user in { data } (a Laravel API Resource); callers get the user itself. */
export async function getMe(): Promise<User> {
  const { data } = await apiFetch<{ data: User }>('/me')
  return data
}

/** Revokes this device's token on the server. */
export function logout(): Promise<void> {
  return apiFetch('/auth/logout', { method: 'POST' })
}

export function requestPasswordReset(email: string): Promise<MessageResponse> {
  return apiFetch('/auth/password-reset', { method: 'POST', body: { email } })
}

export function confirmPasswordReset(input: ResetConfirmInput): Promise<MessageResponse> {
  return apiFetch('/auth/password-reset/confirm', { method: 'POST', body: input })
}
