<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;

/**
 * Forgotten-password flow (spec FR-03), built on Laravel's Password broker, which creates,
 * hashes, expires (60 min) and throttles the reset tokens in password_reset_tokens.
 */
class PasswordResetController extends Controller
{
    /**
     * Email a reset link, if the account exists.
     *
     * The broker's result (sent, unknown user, throttled) is deliberately ignored: answering
     * differently would let anyone find out which emails have accounts.
     */
    public function request(ForgotPasswordRequest $request): JsonResponse
    {
        Password::sendResetLink($request->safe()->only('email'));

        return response()->json(['message' => 'If that email is registered, a reset link has been sent.']);
    }

    /** Set the new password and log out every device, in case the account was compromised. */
    public function confirm(ResetPasswordRequest $request): JsonResponse
    {
        $status = Password::reset(
            $request->safe()->only(['email', 'password', 'password_confirmation', 'token']),
            function (User $user, string $password) {
                $user->forceFill(['password' => $password])->save();
                $user->tokens()->delete();
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            // e.g. "This password reset token is invalid." Rendered as a 422 validation_error.
            throw ValidationException::withMessages(['token' => __($status)]);
        }

        return response()->json(['message' => 'Your password has been reset.']);
    }
}
