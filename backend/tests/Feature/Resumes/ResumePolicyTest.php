<?php

use App\Models\Resume;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

/*
 * ResumePolicy on its own: the owner may do everything; anyone else is refused with a
 * 404, never a 403, so ids can't be probed (ADR 0009).
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('lets the owner view, download, activate and delete', function (string $ability) {
    $owner = User::factory()->create();
    $resume = Resume::factory()->for($owner)->create();

    expect(Gate::forUser($owner)->inspect($ability, $resume)->allowed())->toBeTrue();
})->with(['view', 'download', 'activate', 'delete']);

it('refuses everyone else with a 404', function (string $ability) {
    $resume = Resume::factory()->create();
    $response = Gate::forUser(User::factory()->create())->inspect($ability, $resume);

    expect($response->denied())->toBeTrue()
        ->and($response->status())->toBe(404);
})->with(['view', 'download', 'activate', 'delete']);
