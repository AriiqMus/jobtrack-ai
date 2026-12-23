<?php

namespace App\Http\Requests\Applications;

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Query parameters for GET /api/v1/applications. All optional. Empty values
 * (?status=) arrive as null and mean "not given"; anything else invalid is a 422,
 * never silently ignored.
 */
class ListApplicationsRequest extends FormRequest
{
    /** Lists are always built from the caller's own applications. */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'status' => ['nullable', Rule::enum(ApplicationStatus::class)],
            'source' => ['nullable', Rule::enum(ApplicationSource::class)],
            'search' => ['nullable', 'string', 'max:100'],
            // 1900 floor: Postgres has no year 0, so 0000-01-01 would otherwise be a 500.
            'date_from' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01'],
            'date_to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'after_or_equal:date_from'],
            // Only these exact values, so the column used for sorting is never client text.
            'ordering' => ['nullable', Rule::in(self::orderingValues())],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'between:1,100'],
        ];
    }

    /**
     * Each sortable column, ascending and with "-" for descending.
     *
     * @return list<string>
     */
    private static function orderingValues(): array
    {
        return [...Application::SORTABLE, ...array_map(fn (string $column) => "-{$column}", Application::SORTABLE)];
    }
}
