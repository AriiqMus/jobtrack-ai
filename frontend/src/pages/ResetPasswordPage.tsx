/**
 * /reset-password: one page, two steps, chosen by the URL.
 *   - No ?token        → ask for an email and send the link (RequestStep).
 *   - ?token & ?email  → choose a new password (ConfirmStep). This is the link in the email,
 *                        built by the API as FRONTEND_URL/reset-password?token=…&email=….
 *   - ?token, no email → the link is broken (InvalidLink).
 *
 * No guard: a reset link must work whether or not this browser is logged in.
 */
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { confirmPasswordReset, requestPasswordReset } from '@/api/auth'
import { ApiError } from '@/api/errors'
import { clearToken } from '@/api/token'
import { FormAlert } from '@/components/auth/FormAlert'
import type { LoginState } from '@/components/auth/loginState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { applyApiErrors } from '@/lib/forms'
import {
  resetConfirmSchema,
  type ResetConfirmValues,
  resetRequestSchema,
  type ResetRequestValues,
} from '@/lib/schemas'

const SENT = 'If that email is registered, a reset link has been sent.'
const INVALID_LINK = 'This reset link is invalid or has expired.'

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  // URLSearchParams decodes for us: ann%2Bjobs%40example.com → ann+jobs@example.com.
  const token = params.get('token')
  const email = params.get('email')

  if (!token) return <RequestStep />
  if (!email) return <InvalidLink />
  return <ConfirmStep token={token} email={email} />
}

/** Step 1: email me a link. Answers the same way whether or not the email has an account. */
function RequestStep() {
  const [sent, setSent] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(resetRequestSchema),
    defaultValues: { email: '' },
  })
  const { errors, isSubmitting } = form.formState

  async function onSubmit({ email }: ResetRequestValues) {
    setFormError(null)
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (error) {
      setFormError(applyApiErrors(form, error, ['email']))
    }
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold">Reset your password</h1>
      </CardHeader>
      <CardContent>
        {sent ? (
          <Alert>
            <AlertDescription>{SENT}</AlertDescription>
          </Alert>
        ) : (
          <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
            <FieldGroup>
              <p className="text-sm text-muted-foreground">
                Enter your account's email and we'll send you a link to choose a new password.
              </p>
              <Field data-invalid={!!errors.email}>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={!!errors.email}
                  {...form.register('email')}
                />
                <FieldError errors={[errors.email]} />
              </Field>
              <FormAlert message={formError} />
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Sending…' : 'Send reset link'}
              </Button>
            </FieldGroup>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center text-sm">
        <BackToLogin />
      </CardFooter>
    </Card>
  )
}

/** Step 2: choose a new password, from the emailed link. */
function ConfirmStep({ token, email }: { token: string; email: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [linkInvalid, setLinkInvalid] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(resetConfirmSchema),
    defaultValues: { password: '', password_confirmation: '' },
  })
  const { errors, isSubmitting } = form.formState

  async function onSubmit(values: ResetConfirmValues) {
    setFormError(null)
    try {
      await confirmPasswordReset({ token, email, ...values })
    } catch (error) {
      // A bad, expired or used link comes back as a 422 on a field the user can't edit.
      if (error instanceof ApiError && (error.fields?.token || error.fields?.email)) {
        setLinkInvalid(true)
      } else {
        setFormError(applyApiErrors(form, error, ['password', 'password_confirmation']))
      }
      return
    }

    // The API just logged out every device of this account, so this browser's token (if
    // any) is dead too. Drop it, and everything cached for it, before going to /login.
    clearToken()
    queryClient.removeQueries()
    const state: LoginState = { reason: 'password-reset' }
    navigate('/login', { replace: true, state })
  }

  if (linkInvalid) return <InvalidLink />

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold">Choose a new password</h1>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup>
            <p className="text-sm text-muted-foreground">
              For <span className="font-medium text-foreground">{email}</span>
            </p>
            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">New password</FieldLabel>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                {...form.register('password')}
              />
              <FieldError errors={[errors.password]} />
            </Field>
            <Field data-invalid={!!errors.password_confirmation}>
              <FieldLabel htmlFor="password_confirmation">Confirm new password</FieldLabel>
              <Input
                id="password_confirmation"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.password_confirmation}
                {...form.register('password_confirmation')}
              />
              <FieldError errors={[errors.password_confirmation]} />
            </Field>
            <FormAlert message={formError} />
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Set new password'}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function InvalidLink() {
  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold">Reset your password</h1>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant="destructive">
          <AlertDescription>{INVALID_LINK}</AlertDescription>
        </Alert>
        {/* Same page without ?token, so it renders the request step. */}
        <Button asChild variant="outline" className="w-full">
          <Link to="/reset-password">Request a new link</Link>
        </Button>
      </CardContent>
      <CardFooter className="justify-center text-sm">
        <BackToLogin />
      </CardFooter>
    </Card>
  )
}

function BackToLogin() {
  return (
    <Link to="/login" className="text-muted-foreground underline-offset-4 hover:underline">
      Back to log in
    </Link>
  )
}
