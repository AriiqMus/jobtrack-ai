<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\PersonalAccessToken;

use function Pest\Laravel\postJson;
use function Pest\Laravel\travel;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/auth/login returns a Sanctum token (spec FR-02).
 */

/** The account every test logs in to. */
function ann(): User
{
    return User::factory()->create(['email' => 'ann@example.com', 'password' => 'secret123']);
}

it('returns the user and a token that belongs to them', function () {
    $user = ann();

    $token = postJson('/api/v1/auth/login', ['email' => 'ann@example.com', 'password' => 'secret123'])
        ->assertOk()
        ->assertJsonPath('user.id', $user->id)
        ->assertJsonMissingPath('user.password')
        ->json('token');

    expect(PersonalAccessToken::findToken($token)?->tokenable?->is($user))->toBeTrue();
});

it('logs in regardless of email case and whitespace', function () {
    ann();

    postJson('/api/v1/auth/login', ['email' => ' Ann@Example.com ', 'password' => 'secret123'])->assertOk();
});

it('answers a wrong password and an unknown email identically', function () {
    ann();

    $wrongPassword = postJson('/api/v1/auth/login', ['email' => 'ann@example.com', 'password' => 'wrong999'])
        ->assertUnauthorized()
        ->assertExactJson(['error' => [
            'code' => 'invalid_credentials',
            'message' => 'These credentials do not match our records.',
        ]]);

    $unknownEmail = postJson('/api/v1/auth/login', ['email' => 'nobody@example.com', 'password' => 'wrong999']);

    expect($unknownEmail->status())->toBe(401)
        ->and($unknownEmail->json())->toBe($wrongPassword->json());
});

it('requires email and password', function () {
    ann();

    postJson('/api/v1/auth/login', [])
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['email', 'password']]]);
});

it('names the token after device_name', function () {
    $user = ann();

    postJson('/api/v1/auth/login', ['email' => 'ann@example.com', 'password' => 'secret123', 'device_name' => 'phone']);

    expect($user->tokens()->sole()->name)->toBe('phone');
});

it('counts attempts across email case variants', function () {
    ann();

    foreach (['ann@example.com', 'ANN@example.com', 'Ann@Example.com', 'ann@EXAMPLE.com', ' ann@example.com'] as $email) {
        postJson('/api/v1/auth/login', ['email' => $email, 'password' => 'wrong999'])->assertUnauthorized();
    }

    // The 6th attempt is refused even with the right password.
    postJson('/api/v1/auth/login', ['email' => 'ann@example.com', 'password' => 'secret123'])
        ->assertStatus(429)
        ->assertJsonPath('error.code', 'too_many_requests');
});

it('rejects a token older than 7 days', function () {
    $user = ann();
    $token = $user->createToken('web')->plainTextToken;

    travel(7)->days();
    travel(1)->minutes();

    // Any auth:sanctum route proves the token is refused; /me doesn't exist until Task 5.
    postJson('/api/v1/auth/logout', [], ['Authorization' => "Bearer $token"])->assertUnauthorized();
});

it('accepts a token just under 7 days old', function () {
    $user = ann();
    $token = $user->createToken('web')->plainTextToken;

    travel(7)->days();
    travel(-1)->minutes();

    postJson('/api/v1/auth/logout', [], ['Authorization' => "Bearer $token"])->assertNoContent();
});
