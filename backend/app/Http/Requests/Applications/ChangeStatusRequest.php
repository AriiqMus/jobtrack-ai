<?php

namespace App\Http\Requests\Applications;

use App\Enums\ApplicationStatus;
use Illuminate\Auth\Access\Response;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Input for POST /api/v1/applications/{id}/status. */
class ChangeStatusRequest extends FormRequest
{
    /**
     * Runs before the rules: someone else's application is a 404 even when the body
     * is invalid (ADR 0009).
     */
    public function authorize(): Response
    {
        return Gate::inspect('update', $this->route('application'));
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'status' => ['required', Rule::enum(ApplicationStatus::class)],
        ];
    }
}
