<?php

namespace App\Http\Requests\Concerns;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Trim and lower-case "email" before validation runs, so rules such as unique:users,email
 * and the login lookup see the same form the User model stores.
 *
 * @mixin FormRequest
 */
trait NormalizesEmail
{
    protected function prepareForValidation(): void
    {
        if (is_string($this->input('email'))) {
            $this->merge(['email' => strtolower(trim($this->input('email')))]);
        }
    }
}
