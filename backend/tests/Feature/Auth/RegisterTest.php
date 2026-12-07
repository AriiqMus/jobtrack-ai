<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\PersonalAccessToken;

use function Pest\Laravel\postJson;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/auth/register creates an account and logs it in (returns a token).
 */

/**
 * A valid registration body, with some fields overridden.
 *
 * @param  array<string, mixed>  $overrides
 * @return array<string, mixed>
 */
function registerPayload(array $overrides = []): array
{
    return array_merge([
        'full_name' => 'Ann Lee',
        'email' => 'ann@example.com',
        'password' => 'secret123',
        'password_confirmation' => 'secret123',
    ], $overrides);
}

it('registers a user and returns a token', function () {
    $response = postJson('/api/v1/auth/register', registerPayload())
        ->assertCreated()
        ->assertJsonStructure([
            'user' => ['id', 'full_name', 'email', 'follow_up_days', 'email_reminders', 'created_at'],
            'token',
        ])
        ->assertJsonPath('user.follow_up_days', 7)
        ->assertJsonPath('user.email_reminders', true)
        ->assertJsonMissingPath('user.password');

    expect(Hash::check('secret123', User::sole()->password))->toBeTrue()
        ->and(PersonalAccessToken::findToken($response->json('token')))->not->toBeNull();
});

it('names the token after device_name, defaulting to web', function () {
    postJson('/api/v1/auth/register', registerPayload());
    postJson('/api/v1/auth/register', registerPayload(['email' => 'bob@example.com', 'device_name' => 'phone']));

    expect(PersonalAccessToken::pluck('name')->sort()->values()->all())->toBe(['phone', 'web']);
});

it('rejects an email that exists in any case', function () {
    User::factory()->create(['email' => 'ann@example.com']);

    postJson('/api/v1/auth/register', registerPayload(['email' => ' ANN@example.com ']))
        ->assertUnprocessable()
        ->assertJsonPath('error.fields.email.0', 'The email has already been taken.');
});

it('rejects invalid input', function (array $override, string $field) {
    postJson('/api/v1/auth/register', registerPayload($override))
        ->assertUnprocessable()
        ->assertJsonPath('error.code', 'validation_error')
        ->assertJsonStructure(['error' => ['fields' => [$field]]]);
})->with([
    'password too short' => [['password' => 'ab1', 'password_confirmation' => 'ab1'], 'password'],
    'password without a number' => [['password' => 'abcdefgh', 'password_confirmation' => 'abcdefgh'], 'password'],
    'password without a letter' => [['password' => '12345678', 'password_confirmation' => '12345678'], 'password'],
    'confirmation mismatch' => [['password_confirmation' => 'other123'], 'password'],
    'missing name' => [['full_name' => ''], 'full_name'],
    'name too long' => [['full_name' => str_repeat('a', 151)], 'full_name'],
    'bad email' => [['email' => 'not-an-email'], 'email'],
]);

it('limits registration to 5 per minute per ip', function () {
    foreach (range(1, 5) as $i) {
        postJson('/api/v1/auth/register', registerPayload(['email' => "u$i@example.com"]))->assertCreated();
    }

    postJson('/api/v1/auth/register', registerPayload(['email' => 'u6@example.com']))
        ->assertStatus(429)
        ->assertJsonPath('error.code', 'too_many_requests')
        ->assertHeader('Retry-After');
});
