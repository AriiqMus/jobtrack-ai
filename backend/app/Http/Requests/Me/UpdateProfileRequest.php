<?php

namespace App\Http\Requests\Me;

use App\Http\Requests\Concerns\NormalizesEmail;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Input for PATCH /api/v1/me. Every field is optional; only the ones sent are changed. */
class UpdateProfileRequest extends FormRequest
{
    use NormalizesEmail;

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'full_name' => ['sometimes', 'string', 'min:1', 'max:150'],
            // Unique among *other* users: re-sending your own email is fine.
            'email' => ['sometimes', 'email', 'max:255', Rule::unique('users', 'email')->ignore($this->user())],
            'follow_up_days' => ['sometimes', 'integer', 'between:1,60'],
            'email_reminders' => ['sometimes', 'boolean'],
        ];
    }
}
