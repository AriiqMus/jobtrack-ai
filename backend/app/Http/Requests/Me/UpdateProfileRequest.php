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
            // Changing the email moves password resets to a new inbox, so like a password change it
            // needs the current password: a stolen token alone can't take the account over (ADR 0007).
            'current_password' => [Rule::requiredIf(fn () => $this->changesEmail()), 'string', 'current_password:sanctum'],
        ];
    }

    /** Runs after NormalizesEmail, so "Ann@X.com" counts as the same email as "ann@x.com". */
    private function changesEmail(): bool
    {
        return $this->has('email') && $this->input('email') !== $this->user()?->email;
    }
}
