<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/*
 * The User model matches spec §7.2: UUID key, settings columns with
 * database defaults, normalised email, and Sanctum tokens.
 */

it('uses a uuid primary key and the spec defaults', function () {
    $user = User::factory()->create()->fresh();

    expect(Str::isUuid($user->id))->toBeTrue()
        ->and($user->follow_up_days)->toBe(7)
        ->and($user->email_reminders)->toBeTrue();
});

it('stores email trimmed and lower-cased', function () {
    $user = User::factory()->create(['email' => '  Ann@Example.COM ']);

    expect($user->fresh()->email)->toBe('ann@example.com');
});

it('hashes the password and never serialises it', function () {
    $user = User::factory()->create(['password' => 'secret123']);

    expect(Hash::check('secret123', $user->password))->toBeTrue()
        ->and($user->toArray())->not->toHaveKey('password');
});

it('can own a sanctum token', function () {
    $token = User::factory()->create()->createToken('web');

    expect($token->accessToken->tokenable_id)->toBeString();
});
