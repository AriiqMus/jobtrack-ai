<?php

namespace App\Http\Requests\Concerns;

use App\Enums\ApplicationSource;
use Illuminate\Validation\Rule;

/**
 * Validation shared by creating and editing an application (spec decision 1). Each
 * request adds its own presence rules for company and job_title, and its own status
 * rule: create accepts one, edit refuses it.
 */
trait ApplicationFieldRules
{
    /**
     * @return array<string, list<mixed>>
     */
    protected function applicationFieldRules(): array
    {
        return [
            'company' => ['string', 'max:150'],
            'job_title' => ['string', 'max:150'],
            'location' => ['nullable', 'string', 'max:150'],
            'job_url' => ['nullable', 'string', 'max:500', 'url:http,https'],
            'source' => ['nullable', Rule::enum(ApplicationSource::class)],
            'salary_min' => ['nullable', 'integer', 'between:0,1000000'],
            'salary_max' => ['nullable', 'integer', 'between:0,1000000'],
            // The floor keeps typos like 0000-01-01 (Postgres has no year 0) a 422, not a 500.
            'date_applied' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01'],
            // Must end in Z or an offset like +08:00. A bare "2027-01-05T10:00" (what a plain
            // datetime-local input sends) would otherwise be read as UTC: 8 hours off in Malaysia.
            'interview_at' => ['nullable', 'date', 'regex:/(Z|[+-]\d{2}:\d{2})$/'],
            'job_description' => ['nullable', 'string', 'max:20000'],
            'notes' => ['nullable', 'string', 'max:10000'],
        ];
    }

    /**
     * The message for salary_max when the range is upside down, or null when it's fine.
     * Numeric strings ("5000", which the integer rule accepts) are compared as numbers:
     * as strings, "900" would count as larger than "1000".
     */
    protected function salaryRangeError(mixed $min, mixed $max): ?string
    {
        $min = is_numeric($min) ? (int) $min : null;
        $max = is_numeric($max) ? (int) $max : null;

        if ($min !== null && $max !== null && $max < $min) {
            return 'The maximum salary must be at least the minimum salary.';
        }

        return null;
    }
}
