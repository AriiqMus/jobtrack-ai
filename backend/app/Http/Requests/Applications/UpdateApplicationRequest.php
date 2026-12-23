<?php

namespace App\Http\Requests\Applications;

use App\Http\Requests\Concerns\ApplicationFieldRules;
use App\Models\Application;
use Illuminate\Auth\Access\Response;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Validator;

/**
 * Input for PATCH /api/v1/applications/{id}. Every field is optional; only the ones
 * sent change. Status can't be changed here: it has its own endpoint, which writes
 * the history.
 */
class UpdateApplicationRequest extends FormRequest
{
    use ApplicationFieldRules;

    /**
     * Laravel runs this before the rules. A denied Response is thrown as the policy's
     * 404, so someone else's application gets a 404 even when the body is invalid,
     * never a 422 that would show it exists (ADR 0009).
     */
    public function authorize(): Response
    {
        return Gate::inspect('update', $this->application());
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        // "sometimes": a field's rules only run when the field is in the body.
        $rules = array_map(
            fn (array $fieldRules) => ['sometimes', ...$fieldRules],
            $this->applicationFieldRules(),
        );
        // Present but null (or blank) is refused: these columns can't be empty.
        $rules['company'] = ['sometimes', 'required', ...$this->applicationFieldRules()['company']];
        $rules['job_title'] = ['sometimes', 'required', ...$this->applicationFieldRules()['job_title']];
        // Fails whenever the key is present, even "status": null.
        $rules['status'] = ['missing'];

        return $rules;
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'status.missing' => 'Change the status with POST /applications/{id}/status.',
        ];
    }

    /**
     * @return list<callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                // A value that is sent (even null) wins; otherwise compare with what's stored.
                $error = $this->salaryRangeError(
                    $this->sentOrStored('salary_min'),
                    $this->sentOrStored('salary_max'),
                );
                if ($error !== null) {
                    $validator->errors()->add('salary_max', $error);
                }
            },
        ];
    }

    private function sentOrStored(string $field): mixed
    {
        return array_key_exists($field, $this->all())
            ? $this->input($field)
            : $this->application()->getAttribute($field);
    }

    /** The application from the route; route model binding has already loaded it. */
    private function application(): Application
    {
        /** @var Application */
        return $this->route('application');
    }
}
