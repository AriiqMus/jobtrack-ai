<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\putJson;

uses(RefreshDatabase::class);

/*
 * PUT /api/v1/me/password changes the password and logs out the user's other devices.
 * These tests use real tokens, because they check which tokens survive.
 */

/**
 * @param  array<string, string>  $overrides
 * @return array<string, string>
 */
function passwordChange(array $overrides = []): array
{
    return array_merge([
        'current_password' => 'secret123',
        'password' => 'newpass456',
        'password_confirmation' => 'newpass456',
    ], $overrides);
}

it('changes the password and revokes the other tokens only', function () {
    $user = User::factory()->create(['password' => 'secret123']);
    $current = $user->createToken('laptop')->plainTextToken;
    $user->createToken('phone');

    putJson('/api/v1/me/password', passwordChange(), ['Authorization' => "Bearer $current"])
        ->assertNoContent();

    expect(Hash::check('newpass456', $user->fresh()->password))->toBeTrue()
        ->and($user->tokens()->pluck('name')->all())->toBe(['laptop']);
});

it('requires authentication', function () {
    putJson('/api/v1/me/password', passwordChange())->assertUnauthorized();
});

it('rejects a wrong current password', function () {
    Sanctum::actingAs(User::factory()->create(['password' => 'secret123']));

    putJson('/api/v1/me/password', passwordChange(['current_password' => 'nope1234']))
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['current_password']]]);
});

it('rejects a weak, unconfirmed or unchanged new password', function (array $override) {
    Sanctum::actingAs(User::factory()->create(['password' => 'secret123']));

    putJson('/api/v1/me/password', passwordChange($override))
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['password']]]);
})->with([
    'too short' => [['password' => 'ab1', 'password_confirmation' => 'ab1']],
    'not confirmed' => [['password_confirmation' => 'different9']],
    'same as current' => [['password' => 'secret123', 'password_confirmation' => 'secret123']],
]);
