/**
 * The detail page's edit form (spec D11–D13): one react-hook-form + zod form, in the page's
 * order (interview, notes, details, job description), with a sticky Cancel / Save bar.
 *
 * Save sends only the changed fields (toChanges). Nothing changed means no request at all.
 * A half-typed date or interview time is caught first: the browser reports its value as '',
 * exactly like an emptied field, so only the input's validity.badInput can tell them apart.
 *
 * While editing, the changes are also kept in a draft (useEditDraft, spec D15b), so a session
 * that ends mid-edit doesn't lose them. Every way of closing the form on purpose (Save, Discard,
 * the application gone) clears the draft and tells the hook not to write on unmount.
 */
import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { ApiError } from '@/api/errors'
import type { Application } from '@/api/types'
import { FormAlert } from '@/components/auth/FormAlert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useEditDraft, type HalfTypedField } from '@/hooks/useEditDraft'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useUpdateApplication } from '@/hooks/useUpdateApplication'
import {
  applicationFormSchema,
  FORM_FIELDS,
  timezoneLabel,
  toChanges,
  toFormValues,
  type ApplicationFormValues,
} from '@/lib/applicationForm'
import { SOURCES } from '@/lib/applicationStatus'
import type { AddableField } from './DetailSections'
import { DiscardChangesDialog } from './DiscardChangesDialog'

const NONE = 'none' // Radix Select can't hold '', so "None" has a value of its own

export function EditForm({
  app,
  userId,
  restore,
  focusField,
  onDone,
  onGone,
  onDirtyChange,
  onSavingChange,
}: {
  app: Application
  /** Whose draft this is; without one, no draft is kept. */
  userId?: string
  /** A draft's fields, applied on top of `app` as unsaved changes (Restore). */
  restore?: Partial<ApplicationFormValues>
  focusField?: AddableField
  onDone: () => void
  onGone: () => void
  onDirtyChange?: (dirty: boolean) => void
  onSavingChange?: (saving: boolean) => void
}) {
  // The baseline is the application as it was when Edit was pressed.
  const [original] = useState(() => toFormValues(app))
  const form = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationFormSchema),
    defaultValues: original,
  })
  const { errors, isDirty, isSubmitting } = form.formState

  // The two inputs whose half-typed state only the element itself knows. Their refs keep the
  // last element, so the draft written on unmount can still read its validity.
  const dateInput = useRef<HTMLInputElement | null>(null)
  const interviewInput = useRef<HTMLInputElement | null>(null)
  const badInputFields = useCallback(() => {
    const fields = new Set<HalfTypedField>()
    if (interviewInput.current?.validity.badInput) fields.add('interview_at')
    if (dateInput.current?.validity.badInput) fields.add('date_applied')
    return fields
  }, [])
  const draft = useEditDraft({
    userId,
    applicationId: app.id,
    original,
    getValues: form.getValues,
    badInputFields,
  })
  /** The form closes on purpose: no draft now, and none written as it unmounts. */
  const dropDraft = useCallback(() => {
    draft.discard()
    draft.markLeaving()
  }, [draft])
  useEffect(() => {
    // Every value change, typed or set (Select, Restore), schedules a draft write.
    return form.subscribe({ formState: { values: true }, callback: () => draft.scheduleWrite() })
  }, [form, draft])

  const update = useUpdateApplication(app.id, {
    onGone: () => {
      dropDraft() // the application is gone; its draft could never be saved
      onGone()
    },
  })

  // Leaving with unsaved changes asks first (D15). The guard stays on while a save is in
  // flight; a successful save resets the form to clean before it closes.
  const label = `${app.company}, ${app.job_title}`
  const { blocker } = useUnsavedChangesGuard({ active: isDirty, label, onDiscard: dropDraft })
  const [askingToCancel, setAskingToCancel] = useState(false)
  const blocked = blocker.state === 'blocked'
  const [formError, setFormError] = useState<string | null>(null)
  const [zone] = useState(() => timezoneLabel(new Date()))

  // Restore: the draft's fields become unsaved changes on top of the latest data.
  const [restored] = useState(restore)
  useEffect(() => {
    if (!restored) return
    for (const name of FORM_FIELDS) {
      const value = restored[name]
      if (typeof value === 'string') form.setValue(name, value, { shouldDirty: true })
    }
  }, [restored, form])

  useEffect(() => {
    if (focusField) form.setFocus(focusField)
  }, [focusField, form])
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange])
  useEffect(() => onSavingChange?.(isSubmitting), [isSubmitting, onSavingChange])

  async function save(values: ApplicationFormValues) {
    const changes = toChanges(original, values)
    if (Object.keys(changes).length === 0) {
      dropDraft()
      onDone()
      return
    }
    setFormError(null)
    try {
      const saved = await update.mutateAsync(changes)
      dropDraft()
      form.reset(toFormValues(saved)) // clean again, so nothing asks about unsaved changes
      onDone()
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return // the page shows not-found
      setFormError(applyErrors(error))
    }
  }

  /** 422 field errors go under their inputs; anything else becomes one message at the top. */
  function applyErrors(error: unknown): string | null {
    if (error instanceof ApiError && error.status === 422 && error.fields) {
      const fields = error.fields
      const shown = FORM_FIELDS.filter((name) => fields[name]?.length)
      shown.forEach((name) => form.setError(name, { message: fields[name][0] }))
      return Object.keys(fields).every((name) => (shown as readonly string[]).includes(name))
        ? null
        : error.message
    }
    return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    draft.writeNow() // a 401 answer ends the session before any later write could happen
    let halfTyped = false
    if (interviewInput.current?.validity.badInput) {
      form.setError('interview_at', { message: 'Enter a complete date and time' })
      halfTyped = true
    }
    if (dateInput.current?.validity.badInput) {
      form.setError('date_applied', { message: 'Enter a complete date' })
      halfTyped = true
    }
    if (halfTyped) return
    void form.handleSubmit(save)(event)
  }

  const interviewField = form.register('interview_at')
  const dateField = form.register('date_applied')

  return (
    <form
      noValidate
      aria-label="Edit application"
      onSubmit={onSubmit}
      className="min-w-0 space-y-4"
    >
      <FormSection title="Interview">
        <Field data-invalid={!!errors.interview_at}>
          <FieldLabel htmlFor="edit-interview_at">Interview time</FieldLabel>
          <Input
            id="edit-interview_at"
            type="datetime-local"
            aria-invalid={!!errors.interview_at}
            {...interviewField}
            ref={(el) => {
              interviewField.ref(el)
              if (el) interviewInput.current = el
            }}
          />
          <FieldDescription>In your timezone ({zone}). Leave empty if none.</FieldDescription>
          <FieldError errors={[errors.interview_at]} />
        </Field>
      </FormSection>

      <FormSection title="Notes">
        <Field data-invalid={!!errors.notes}>
          <FieldLabel htmlFor="edit-notes">Notes</FieldLabel>
          <Textarea
            id="edit-notes"
            rows={4}
            aria-invalid={!!errors.notes}
            {...form.register('notes')}
          />
          <FieldDescription>Up to 10,000 characters</FieldDescription>
          <FieldError errors={[errors.notes]} />
        </Field>
      </FormSection>

      <FormSection title="Details">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField form={form} name="company" label="Company" autoComplete="organization" />
          <TextField form={form} name="job_title" label="Job title" />
          <TextField form={form} name="location" label="Location" />
          <Field data-invalid={!!errors.source}>
            <FieldLabel htmlFor="edit-source">Source</FieldLabel>
            <Controller
              control={form.control}
              name="source"
              render={({ field }) => (
                <Select
                  value={field.value === '' ? NONE : field.value}
                  onValueChange={(value) => field.onChange(value === NONE ? '' : value)}
                >
                  <SelectTrigger
                    id="edit-source"
                    onBlur={field.onBlur}
                    ref={field.ref}
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {SOURCES.map((source) => (
                      <SelectItem key={source} value={source}>
                        {source}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError errors={[errors.source]} />
          </Field>
        </div>
        <TextField form={form} name="job_url" label="Job link" type="url" inputMode="url" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            form={form}
            name="salary_min"
            label="Minimum salary (RM / month)"
            inputMode="numeric"
          />
          <TextField
            form={form}
            name="salary_max"
            label="Maximum salary (RM / month)"
            inputMode="numeric"
          />
        </div>
        <Field data-invalid={!!errors.date_applied}>
          <FieldLabel htmlFor="edit-date_applied">Date applied</FieldLabel>
          <Input
            id="edit-date_applied"
            type="date"
            min="1900-01-01"
            aria-invalid={!!errors.date_applied}
            {...dateField}
            ref={(el) => {
              dateField.ref(el)
              if (el) dateInput.current = el
            }}
          />
          <FieldError errors={[errors.date_applied]} />
        </Field>
      </FormSection>

      <FormSection title="Job description">
        <Field data-invalid={!!errors.job_description}>
          <FieldLabel htmlFor="edit-job_description">Job description</FieldLabel>
          <Textarea
            id="edit-job_description"
            rows={8}
            aria-invalid={!!errors.job_description}
            {...form.register('job_description')}
          />
          <FieldDescription>Paste the posting. Up to 20,000 characters</FieldDescription>
          <FieldError errors={[errors.job_description]} />
        </Field>
      </FormSection>

      <FormAlert message={formError} />

      {/* Sticky above the phone's bottom menu (AppLayout pads 5rem for it), flush on desktop. */}
      <div className="sticky bottom-20 z-10 flex items-center justify-between gap-3 border-t bg-background py-3 md:bottom-0">
        <span className="text-sm text-muted-foreground">{isDirty && '● Unsaved changes'}</span>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => (isDirty ? setAskingToCancel(true) : onDone())}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>

      <DiscardChangesDialog
        open={askingToCancel || blocked}
        label={label}
        onKeep={() => (blocked ? blocker.reset?.() : setAskingToCancel(false))}
        onDiscard={() => {
          dropDraft()
          if (blocked) {
            blocker.proceed?.()
          } else {
            setAskingToCancel(false)
            onDone()
          }
        }}
      />
    </form>
  )
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-lg border p-4">
      <legend className="px-1 font-medium">{title}</legend>
      <FieldGroup>{children}</FieldGroup>
    </fieldset>
  )
}

type TextFieldName = 'company' | 'job_title' | 'location' | 'job_url' | 'salary_min' | 'salary_max'

/** A labelled one-line text input with its error. */
function TextField({
  form,
  name,
  label,
  type = 'text',
  inputMode,
  autoComplete,
}: {
  form: ReturnType<typeof useForm<ApplicationFormValues>>
  name: TextFieldName
  label: string
  type?: 'text' | 'url'
  inputMode?: 'numeric' | 'url'
  autoComplete?: string
}) {
  const error = form.formState.errors[name]
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={`edit-${name}`}>{label}</FieldLabel>
      <Input
        id={`edit-${name}`}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete ?? 'off'}
        aria-invalid={!!error}
        {...form.register(name)}
      />
      <FieldError errors={[error]} />
    </Field>
  )
}
