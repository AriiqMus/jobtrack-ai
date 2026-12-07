<?php

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;

use function Pest\Laravel\postJson;

uses(RefreshDatabase::class);

/*
 * Password reset by email (spec FR-03):
 *   POST /api/v1/auth/password-reset          sends a link to the frontend's reset page
 *   POST /api/v1/auth/password-reset/confirm  sets the new password with the emailed token
 *
 * Notification::fake() records notifications instead of sending them.
 */

beforeEach(function () {
    Notification::fake();
});

/** The account whose password gets reset. */
function resetUser(): User
{
    return User::factory()->create(['email' => 'ann@example.com', 'password' => 'secret123']);
}

/**
 * @return array<string, string>
 */
function resetConfirmation(string $token): array
{
    return [
        'token' => $token,
        'email' => 'ann@example.com',
        'password' => 'newpass456',
        'password_confirmation' => 'newpass456',
    ];
}

it('emails a reset link that points at the frontend', function () {
    $user = resetUser();

    postJson('/api/v1/auth/password-reset', ['email' => 'Ann@example.com'])->assertOk();

    Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification) use ($user) {
        $url = $notification->toMail($user)->actionUrl;

        return str_starts_with($url, 'http://localhost:5173/reset-password?token=')
            && str_contains($url, '&email=ann%40example.com');
    });
});

it('answers an unknown email exactly like a known one', function () {
    resetUser();

    $known = postJson('/api/v1/auth/password-reset', ['email' => 'ann@example.com'])->json();

    postJson('/api/v1/auth/password-reset', ['email' => 'ghost@example.com'])
        ->assertOk()
        ->assertExactJson($known);

    Notification::assertSentTimes(ResetPassword::class, 1);
});

it('answers a repeated request for a known email exactly like an unknown email', function () {
    resetUser();

    $first = postJson('/api/v1/auth/password-reset', ['email' => 'ann@example.com'])->json();

    // Laravel's broker refuses a second link within 60 seconds; the client must not be able to tell.
    postJson('/api/v1/auth/password-reset', ['email' => 'ann@example.com'])
        ->assertOk()
        ->assertExactJson($first);
});

it('requires a valid email to request a link', function () {
    postJson('/api/v1/auth/password-reset', ['email' => 'nope'])
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['email']]]);
});

it('resets the password and revokes every token', function () {
    $user = resetUser();
    $user->createToken('laptop');
    $user->createToken('phone');

    postJson('/api/v1/auth/password-reset/confirm', resetConfirmation(Password::createToken($user)))
        ->assertOk()
        ->assertExactJson(['message' => 'Your password has been reset.']);

    expect(Hash::check('newpass456', $user->fresh()->password))->toBeTrue()
        ->and($user->tokens()->count())->toBe(0);
});

it('answers a bad token for an unknown email exactly like for a known one', function () {
    resetUser();

    $known = postJson('/api/v1/auth/password-reset/confirm', resetConfirmation('bogus'))->json();

    postJson('/api/v1/auth/password-reset/confirm', [...resetConfirmation('bogus'), 'email' => 'ghost@example.com'])
        ->assertUnprocessable()
        ->assertExactJson($known);
});

it('rejects an invalid token', function () {
    resetUser();

    postJson('/api/v1/auth/password-reset/confirm', resetConfirmation('bogus'))
        ->assertUnprocessable()
        ->assertJsonPath('error.code', 'validation_error')
        ->assertJsonStructure(['error' => ['fields' => ['token']]]);
});

it('rejects a reset token that was already used', function () {
    $user = resetUser();
    $body = resetConfirmation(Password::createToken($user));

    postJson('/api/v1/auth/password-reset/confirm', $body)->assertOk();
    postJson('/api/v1/auth/password-reset/confirm', $body)->assertUnprocessable();
});

it('rejects a weak new password', function () {
    $user = resetUser();

    postJson('/api/v1/auth/password-reset/confirm', [
        ...resetConfirmation(Password::createToken($user)),
        'password' => 'short',
        'password_confirmation' => 'short',
    ])->assertUnprocessable()->assertJsonStructure(['error' => ['fields' => ['password']]]);
});
