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
            // One message for every failure. The broker's own statuses tell "no such user" apart
            // from "bad token", which would reveal which emails are registered.
            throw ValidationException::withMessages(['token' => __(Password::INVALID_TOKEN)]);
        }

        return response()->json(['message' => 'Your password has been reset.']);
    }
}
