<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

use function Pest\Laravel\postJson;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/auth/logout revokes only the token that made the request (spec FR-02).
 */

it('revokes only the token that sent the request', function () {
    $user = User::factory()->create();
    $laptop = $user->createToken('laptop')->plainTextToken;
    $phone = $user->createToken('phone')->plainTextToken;

    postJson('/api/v1/auth/logout', [], ['Authorization' => "Bearer $laptop"])->assertNoContent();

    expect($user->tokens()->pluck('name')->all())->toBe(['phone']);

    // In a test, all requests share one app, and the auth guard remembers the last user.
    // Forget it so each request below is authenticated from its own token.
    app('auth')->forgetGuards();
    postJson('/api/v1/auth/logout', [], ['Authorization' => "Bearer $laptop"])->assertUnauthorized();

    app('auth')->forgetGuards();
    postJson('/api/v1/auth/logout', [], ['Authorization' => "Bearer $phone"])->assertNoContent();
});

it('rejects a guest', function () {
    postJson('/api/v1/auth/logout')
        ->assertUnauthorized()
        ->assertJsonPath('error.code', 'unauthenticated');
});
