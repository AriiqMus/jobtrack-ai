/**
 * /register. Like LoginPage, it doesn't navigate: registering stores a token, and GuestOnly
 * then sends the new user to /dashboard.
 */
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { FormAlert } from '@/components/auth/FormAlert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/hooks/useAuth'
import { applyApiErrors } from '@/lib/forms'
import { registerSchema, type RegisterValues } from '@/lib/schemas'

const FIELDS = ['full_name', 'email', 'password', 'password_confirmation'] as const

export function RegisterPage() {
  const { register: registerAccount } = useAuth()

  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: '', email: '', password: '', password_confirmation: '' },
  })
  const { errors, isSubmitting } = form.formState
  const [formError, setFormError] = useState<string | null>(null)

  async function onSubmit(values: RegisterValues) {
    setFormError(null)
    try {
      await registerAccount(values)
    } catch (error) {
      setFormError(applyApiErrors(form, error, FIELDS))
    }
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold">Create your account</h1>
      </CardHeader>

      <CardContent>
        <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup>
            <Field data-invalid={!!errors.full_name}>
              <FieldLabel htmlFor="full_name">Full name</FieldLabel>
              <Input
                id="full_name"
                autoComplete="name"
                aria-invalid={!!errors.full_name}
                {...form.register('full_name')}
              />
              <FieldError errors={[errors.full_name]} />
            </Field>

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
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                aria-describedby="password-hint"
                {...form.register('password')}
              />
              <FieldDescription id="password-hint">
                At least 8 characters, with a letter and a number.
              </FieldDescription>
              <FieldError errors={[errors.password]} />
            </Field>

            <Field data-invalid={!!errors.password_confirmation}>
              <FieldLabel htmlFor="password_confirmation">Confirm password</FieldLabel>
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
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>

      <CardFooter className="justify-center text-sm text-muted-foreground">
        Already have an account?&nbsp;
        <Link
          to="/login"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Log in
        </Link>
      </CardFooter>
    </Card>
  )
}
