<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\getJson;
use function Pest\Laravel\patchJson;

uses(RefreshDatabase::class);

/*
 * GET and PATCH /api/v1/me: the logged-in user's profile and reminder settings.
 * Sanctum::actingAs() logs a user in for the test without creating a real token.
 */

it('requires authentication', function () {
    getJson('/api/v1/me')->assertUnauthorized();
    patchJson('/api/v1/me', ['full_name' => 'X'])->assertUnauthorized();
});

it('shows the current user', function () {
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    getJson('/api/v1/me')
        ->assertOk()
        ->assertJsonPath('data.id', $user->id)
        ->assertJsonPath('data.email', $user->email)
        ->assertJsonMissingPath('data.password');
});

it('updates only the fields sent', function () {
    Sanctum::actingAs(User::factory()->create(['full_name' => 'Ann']));

    patchJson('/api/v1/me', ['follow_up_days' => 14, 'email_reminders' => false])
        ->assertOk()
        ->assertJsonPath('data.follow_up_days', 14)
        ->assertJsonPath('data.email_reminders', false)
        ->assertJsonPath('data.full_name', 'Ann');
});

it('saves the changes', function () {
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    patchJson('/api/v1/me', [
        'full_name' => 'Ann Lee',
        'email' => 'new@example.com',
        'current_password' => 'password', // the factory's password
    ])->assertOk();

    $saved = $user->fresh();

    expect($saved?->full_name)->toBe('Ann Lee')
        ->and($saved?->email)->toBe('new@example.com');
});

// A stolen token alone must not be enough to move the account to another inbox (ADR 0007).
it('requires the current password to change email', function (array $body) {
    $user = User::factory()->create(['email' => 'ann@example.com']);
    Sanctum::actingAs($user);

    patchJson('/api/v1/me', ['email' => 'thief@example.com', ...$body])
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['current_password']]]);

    expect($user->fresh()?->email)->toBe('ann@example.com');
})->with([
    'missing' => [[]],
    'wrong' => [['current_password' => 'wrong999']],
]);

it('ignores fields that are not editable', function () {
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    patchJson('/api/v1/me', ['id' => '00000000-0000-0000-0000-000000000000', 'password' => 'hacked123'])->assertOk();

    expect($user->fresh()->id)->toBe($user->id)
        ->and(Hash::check('password', $user->fresh()->password))->toBeTrue();
});

it('lets a user keep their own email', function () {
    Sanctum::actingAs(User::factory()->create(['email' => 'ann@example.com']));

    patchJson('/api/v1/me', ['email' => 'Ann@Example.com'])
        ->assertOk()
        ->assertJsonPath('data.email', 'ann@example.com');
});

it('rejects an email taken by another user in any case', function () {
    User::factory()->create(['email' => 'bob@example.com']);
    Sanctum::actingAs(User::factory()->create());

    patchJson('/api/v1/me', ['email' => 'BOB@example.com'])
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['email']]]);
});

it('validates settings', function (array $body, string $field) {
    Sanctum::actingAs(User::factory()->create());

    patchJson('/api/v1/me', $body)
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => [$field]]]);
})->with([
    'follow-up days below 1' => [['follow_up_days' => 0], 'follow_up_days'],
    'follow-up days above 60' => [['follow_up_days' => 61], 'follow_up_days'],
    'follow-up days not a number' => [['follow_up_days' => 'abc'], 'follow_up_days'],
    'reminders not a boolean' => [['email_reminders' => 'maybe'], 'email_reminders'],
    'empty name' => [['full_name' => ''], 'full_name'],
    'name too long' => [['full_name' => str_repeat('a', 151)], 'full_name'],
    'bad email' => [['email' => 'nope'], 'email'],
]);
