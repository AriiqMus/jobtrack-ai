import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'
import type { ApplicationStatus } from '@/api/types'
import { FormAlert } from '@/components/auth/FormAlert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCreateApplication } from '@/hooks/useCreateApplication'
import { STATUSES } from '@/lib/applicationStatus'
import { fromHere, type DetailState } from '@/lib/backTarget'
import { applyApiErrors } from '@/lib/forms'
import { quickAddSchema, type QuickAddValues } from '@/lib/schemas'

const FIELDS = ['company', 'job_title', 'status'] as const

/**
 * Quick-add (US-02): company, job title and status, nothing else. The rest of an application
 * is filled in on its detail page: "Add and fill in details" opens it there in edit mode.
 */
export function QuickAddDialog({
  open,
  onOpenChange,
  defaultStatus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultStatus: ApplicationStatus
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add application</DialogTitle>
          <DialogDescription>Add the rest of the details later, on its page.</DialogDescription>
        </DialogHeader>
        {/* The content unmounts when the dialog closes, so every open starts a fresh form:
            empty, with defaultStatus chosen (Saved from the header, or a column's status). */}
        <QuickAddForm defaultStatus={defaultStatus} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function QuickAddForm({
  defaultStatus,
  onDone,
}: {
  defaultStatus: ApplicationStatus
  onDone: () => void
}) {
  const create = useCreateApplication()
  const navigate = useNavigate()
  const location = useLocation()
  const form = useForm({
    resolver: zodResolver(quickAddSchema),
    defaultValues: { company: '', job_title: '', status: defaultStatus },
  })
  // isSubmitting turns on as soon as the form is submitted, and React re-renders after each
  // click before the next one, so a double click finds Add already disabled.
  const { errors, isSubmitting } = form.formState
  const [formError, setFormError] = useState<string | null>(null)

  /**
   * Add stays where you are. With `open` ("Add and fill in details"), the new application's
   * page opens in edit mode; its detail is already cached, and Back returns here.
   */
  async function save(values: QuickAddValues, { open }: { open: boolean }) {
    setFormError(null)
    try {
      const app = await create.mutateAsync(values)
      onDone()
      if (open) {
        const state: DetailState = { ...fromHere(location), edit: true }
        void navigate(`/applications/${app.id}`, { state })
      }
    } catch (error) {
      setFormError(applyApiErrors(form, error, FIELDS))
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit((values) => save(values, { open: false }))}>
      <FieldGroup>
        <Field data-invalid={!!errors.company}>
          <FieldLabel htmlFor="quick-add-company">Company</FieldLabel>
          <Input
            id="quick-add-company"
            autoComplete="organization"
            aria-invalid={!!errors.company}
            {...form.register('company')}
          />
          <FieldError errors={[errors.company]} />
        </Field>

        <Field data-invalid={!!errors.job_title}>
          <FieldLabel htmlFor="quick-add-job-title">Job title</FieldLabel>
          <Input
            id="quick-add-job-title"
            aria-invalid={!!errors.job_title}
            {...form.register('job_title')}
          />
          <FieldError errors={[errors.job_title]} />
        </Field>

        <Field data-invalid={!!errors.status}>
          <FieldLabel htmlFor="quick-add-status">Status</FieldLabel>
          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id="quick-add-status"
                  aria-invalid={!!errors.status}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.status]} />
        </Field>

        <FormAlert message={formError} />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          {/* type="button": Enter in a field means Add, the form's only submit button. */}
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={form.handleSubmit((values) => save(values, { open: true }))}
          >
            Add and fill in details
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Adding…' : 'Add'}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
