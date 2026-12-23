<?php

use App\Models\Application;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;

uses(RefreshDatabase::class);

/*
 * ApplicationPolicy on its own: the owner may view, edit and delete; anyone else is
 * refused with a 404, never a 403, so ids can't be probed (ADR 0009).
 */

it('lets the owner view, update and delete', function (string $ability) {
    $owner = User::factory()->create();
    $application = Application::factory()->for($owner)->create();

    expect(Gate::forUser($owner)->inspect($ability, $application)->allowed())->toBeTrue();
})->with(['view', 'update', 'delete']);

it('refuses everyone else with a 404', function (string $ability) {
    $application = Application::factory()->create();
    $response = Gate::forUser(User::factory()->create())->inspect($ability, $application);

    expect($response->denied())->toBeTrue()
        ->and($response->status())->toBe(404);
})->with(['view', 'update', 'delete']);
