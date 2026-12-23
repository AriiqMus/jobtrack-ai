/**
 * Form validation rules (zod). They mirror the API's rules so most mistakes are caught before
 * a request is sent. The API is still the source of truth; its 422 errors are shown too
 * (see applyApiErrors in forms.ts).
 *
 * Server rules (backend Form Requests): email valid; password Password::min(8)->letters()
 * ->numbers() and confirmed; full_name max 150.
 */
import { z } from 'zod'
import { STATUSES } from './applicationStatus'

/** Trimmed first, so " Ann@X.com " passes. The server lower-cases it. */
const emailField = z
  .string()
  .trim()
  .pipe(z.email({ error: 'Enter a valid email address.' }))

/** For choosing a password (register, reset). Login only checks that one was typed. */
const newPasswordField = z
  .string()
  .min(8, { error: 'Password must be at least 8 characters.' })
  .regex(/[A-Za-z]/, { error: 'Password must include a letter and a number.' })
  .regex(/\d/, { error: 'Password must include a letter and a number.' })

/** Adds "Passwords don't match." to password_confirmation. */
function passwordsMatch(values: { password: string; password_confirmation: string }) {
  return values.password === values.password_confirmation
}
const mismatch = { error: "Passwords don't match.", path: ['password_confirmation'] }

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, { error: 'Enter your password.' }),
})

export const registerSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(1, { error: 'Enter your name.' })
      .max(150, { error: 'Name must be 150 characters or fewer.' }),
    email: emailField,
    password: newPasswordField,
    password_confirmation: z.string(),
  })
  .refine(passwordsMatch, mismatch)

export const resetRequestSchema = z.object({ email: emailField })

export const resetConfirmSchema = z
  .object({ password: newPasswordField, password_confirmation: z.string() })
  .refine(passwordsMatch, mismatch)

/** Quick-add (US-02): the three fields the API needs to create an application. Max 150 each. */
export const quickAddSchema = z.object({
  company: z
    .string()
    .trim()
    .min(1, { error: 'Enter the company.' })
    .max(150, { error: 'Company must be 150 characters or fewer.' }),
  job_title: z
    .string()
    .trim()
    .min(1, { error: 'Enter the job title.' })
    .max(150, { error: 'Job title must be 150 characters or fewer.' }),
  status: z.enum(STATUSES),
})

// What each form's onSubmit receives (after trimming).
export type LoginValues = z.infer<typeof loginSchema>
export type RegisterValues = z.infer<typeof registerSchema>
export type ResetRequestValues = z.infer<typeof resetRequestSchema>
export type ResetConfirmValues = z.infer<typeof resetConfirmSchema>
export type QuickAddValues = z.infer<typeof quickAddSchema>
