// Shapes of the API's JSON responses. Keep in step with backend/app/Http/Resources/UserResource.php.

export type User = {
  id: string
  full_name: string
  email: string
  follow_up_days: number
  email_reminders: boolean
  created_at: string // ISO 8601
}

/** What register and login return. */
export type AuthResponse = {
  user: User
  token: string
}

/** What the password-reset endpoints return. */
export type MessageResponse = {
  message: string
}
