/**
 * /login. Logging in doesn't navigate from here: once the token is stored, GuestOnly sees an
 * authenticated user and sends them on (to the page they wanted, or /dashboard). One place
 * redirects, so two navigations can't race.
 */
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation } from 'react-router'
import { FormAlert } from '@/components/auth/FormAlert'
import type { LoginState } from '@/components/auth/loginState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/hooks/useAuth'
import { applyApiErrors } from '@/lib/forms'
import { loginSchema, type LoginValues } from '@/lib/schemas'

const NOTICES: Record<NonNullable<LoginState['reason']>, string> = {
  expired: 'Your session has expired. Please log in again.',
  'password-reset': 'Your password has been reset. Log in with your new password.',
}

export function LoginPage() {
  const { login } = useAuth()
  const state = useLocation().state as LoginState | null
  const notice = state?.reason ? NOTICES[state.reason] : null

  const form = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })
  const { errors, isSubmitting } = form.formState
  const [formError, setFormError] = useState<string | null>(null)

  async function onSubmit(values: LoginValues) {
    setFormError(null)
    try {
      await login(values)
    } catch (error) {
      setFormError(applyApiErrors(form, error, ['email', 'password']))
    }
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold">Log in</h1>
      </CardHeader>

      <CardContent className="space-y-4">
        {notice && (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}

        {/* noValidate: our zod messages instead of the browser's own pop-ups. */}
        <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup>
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

            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                {...form.register('password')}
              />
              <FieldError errors={[errors.password]} />
            </Field>

            <FormAlert message={formError} />

            {/* Disabled while the request runs: a second click can't create a second token. */}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Logging in…' : 'Log in'}
            </Button>

            <Link
              to="/reset-password"
              className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Forgot your password?
            </Link>
          </FieldGroup>
        </form>
      </CardContent>

      <CardFooter className="justify-center text-sm text-muted-foreground">
        New here?&nbsp;
        <Link
          to="/register"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </CardFooter>
    </Card>
  )
}
