<?php

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\getJson;

uses(RefreshDatabase::class);

/*
 * GET /api/v1/applications/{id}: one application with its status history. Someone
 * else's application looks exactly like one that doesn't exist (ADR 0009).
 */

it('shows an application with its history newest first', function () {
    $user = User::factory()->create();
    $application = Application::factory()->for($user)->withStatus(ApplicationStatus::Applied)->create([
        'notes' => 'Ask about the tech stack.',
        'job_description' => 'Laravel and Postgres.',
    ]);
    Sanctum::actingAs($user);

    $response = getJson("/api/v1/applications/{$application->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $application->id)
        ->assertJsonPath('data.status', 'Applied')
        ->assertJsonPath('data.status_history.0.to_status', 'Applied')
        ->assertJsonPath('data.status_history.1.to_status', 'Saved')
        ->assertJsonPath('data.status_history.1.from_status', null)
        ->assertJsonPath('data.notes', 'Ask about the tech stack.')
        ->assertJsonPath('data.job_description', 'Laravel and Postgres.');

    expect($response->json('data'))->not->toHaveKey('user_id');
});

it("returns the same 404 for another user's application and an unknown id", function () {
    $someoneElses = Application::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    $notFound = ['error' => ['code' => 'not_found', 'message' => 'Not found.']];

    expect(getJson("/api/v1/applications/{$someoneElses->id}")->assertNotFound()->json())->toBe($notFound)
        ->and(getJson('/api/v1/applications/'.Str::uuid())->assertNotFound()->json())->toBe($notFound);
});

it('returns 404 for an id that is not a uuid', function () {
    Sanctum::actingAs(User::factory()->create());

    getJson('/api/v1/applications/123')->assertNotFound();
});

it('requires a token', function () {
    $application = Application::factory()->create();

    getJson("/api/v1/applications/{$application->id}")
        ->assertUnauthorized()
        ->assertJsonPath('error.code', 'unauthenticated');
});
