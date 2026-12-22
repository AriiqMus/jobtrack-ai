<?php

namespace App\Http\Requests\Applications;

use App\Enums\ApplicationStatus;
use App\Http\Requests\Concerns\ApplicationFieldRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** Input for POST /api/v1/applications. */
class StoreApplicationRequest extends FormRequest
{
    use ApplicationFieldRules;

    /** Any logged-in user may create applications for themselves. */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        $rules = $this->applicationFieldRules();
        array_unshift($rules['company'], 'required');
        array_unshift($rules['job_title'], 'required');
        // Optional starting status; missing or null means Saved.
        $rules['status'] = ['nullable', Rule::enum(ApplicationStatus::class)];

        return $rules;
    }

    /**
     * @return list<callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $error = $this->salaryRangeError($this->input('salary_min'), $this->input('salary_max'));
                if ($error !== null) {
                    $validator->errors()->add('salary_max', $error);
                }
            },
        ];
    }
}
