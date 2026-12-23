import { Search } from 'lucide-react'
import { type KeyboardEvent, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { hasFilters } from '@/hooks/useApplicationsTable'
import type { SearchDraft } from '@/hooks/useSearchDraft'
import { SEARCH_MAX, isDateOnly, type TableParams } from '@/lib/applicationFilters'
import { SOURCES, STATUSES, isSource, isStatus } from '@/lib/applicationStatus'

/** Radix Select can't have an empty value, so "All" stands for "no filter". */
const ALL = 'all'

/**
 * The table's search, Status, Source and date filters (spec D10, FR-07). Every change goes
 * through `update`, which resets the table to page 1. The board isn't filtered in this version.
 */
export function TableFilters({
  params,
  update,
  search,
  onClear,
}: {
  params: TableParams
  update: (next: Partial<TableParams>) => void
  search: SearchDraft
  onClear: () => void
}) {
  // The URL's own date_to, before the parser drops one that's earlier than date_from.
  const [searchParams] = useSearchParams()
  const rawFrom = searchParams.get('date_from')
  const rawTo = searchParams.get('date_to')
  const datesBackwards = isDateOnly(rawFrom) && isDateOnly(rawTo) && rawTo < rawFrom

  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="relative w-full sm:w-64">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Search"
          placeholder="Search company or job title"
          maxLength={SEARCH_MAX}
          value={search.value}
          onChange={(event) => search.onChange(event.target.value)}
          className="pl-8"
        />
      </div>

      <FilterSelect
        label="Status"
        value={params.status}
        options={STATUSES}
        onChange={(value) => update({ status: isStatus(value) ? value : undefined })}
      />
      <FilterSelect
        label="Source"
        value={params.source}
        options={SOURCES}
        onChange={(value) => update({ source: isSource(value) ? value : undefined })}
      />

      <DateFilter
        id="filter-date-from"
        label="From"
        urlValue={rawFrom && isDateOnly(rawFrom) ? rawFrom : ''}
        onCommit={(date_from) => update({ date_from })}
      />
      <DateFilter
        id="filter-date-to"
        label="To"
        urlValue={rawTo && isDateOnly(rawTo) ? rawTo : ''}
        onCommit={(date_to) => update({ date_to })}
        error={datesBackwards ? "End date can't be before start date." : undefined}
      />

      {(hasFilters(params) || datesBackwards || search.value.trim() !== '') && (
        <Button variant="ghost" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  )
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string | undefined
  options: readonly string[]
  onChange: (value: string) => void
}) {
  const id = `filter-${label.toLowerCase()}`
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </label>
      <Select value={value ?? ALL} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All</SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/**
 * A date input that writes to the URL on blur or Enter, not on every change: while a year is
 * typed digit by digit the value is briefly incomplete, and writing that would empty the field.
 * It takes the URL's value again whenever the URL changes (Clear filters, Back).
 */
function DateFilter({
  id,
  label,
  urlValue,
  onCommit,
  error,
}: {
  id: string
  label: string
  urlValue: string
  onCommit: (value: string | undefined) => void
  error?: string
}) {
  const [value, setValue] = useState(urlValue)
  const [seenUrl, setSeenUrl] = useState(urlValue)
  if (urlValue !== seenUrl) {
    setSeenUrl(urlValue)
    setValue(urlValue)
  }

  const commit = () => {
    if (value === urlValue) return
    if (value === '') onCommit(undefined)
    else if (isDateOnly(value)) onCommit(value)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit()
  }

  const errorId = `${id}-error`
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-sm text-muted-foreground">
          {label}
        </label>
        <Input
          id={id}
          type="date"
          className="w-40"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
