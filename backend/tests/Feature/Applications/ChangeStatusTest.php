<?php

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\postJson;
use function Pest\Laravel\travelTo;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/applications/{id}/status: the only way to change a status, so every
 * change writes one history row (FR-05, FR-06). Ownership is checked before
 * validation (ADR 0009).
 */

/** An application with the given status, owned by a new, logged-in user. */
function ownApplicationWithStatus(ApplicationStatus $status = ApplicationStatus::Saved): Application
{
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    return Application::factory()->for($user)->withStatus($status)->create();
}

it('changes the status and returns the new history', function () {
    $application = ownApplicationWithStatus();

    postJson("/api/v1/applications/{$application->id}/status", ['status' => 'Interview'])
        ->assertOk()
        ->assertJsonPath('data.status', 'Interview')
        ->assertJsonPath('data.status_history.0.from_status', 'Saved')
        ->assertJsonPath('data.status_history.0.to_status', 'Interview')
        ->assertJsonCount(2, 'data.status_history');

    expect($application->fresh()->status)->toBe(ApplicationStatus::Interview);
});

it('returns 200 and writes nothing for the same status', function () {
    $application = ownApplicationWithStatus(ApplicationStatus::Applied);

    postJson("/api/v1/applications/{$application->id}/status", ['status' => 'Applied'])
        ->assertOk()
        ->assertJsonPath('data.status', 'Applied');

    expect($application->statusHistory()->count())->toBe(2);
});

it('fills date_applied with the Kuala Lumpur date when moving to Applied', function () {
    // 17:30 UTC on the 9th is already the 10th in Kuala Lumpur.
    travelTo(CarbonImmutable::parse('2027-01-09 17:30:00', 'UTC'));
    $application = ownApplicationWithStatus();

    postJson("/api/v1/applications/{$application->id}/status", ['status' => 'Applied'])
        ->assertOk()
        ->assertJsonPath('data.date_applied', '2027-01-10');
});

it('rejects an unknown or missing status', function (?string $status) {
    $application = ownApplicationWithStatus();

    postJson("/api/v1/applications/{$application->id}/status", ['status' => $status])
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('status', 'error.fields');

    expect($application->statusHistory()->count())->toBe(1);
})->with(['unknown' => 'Hired', 'wrong case' => 'applied', 'null' => null]);

it("does not change another user's application", function () {
    $someoneElses = Application::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    postJson("/api/v1/applications/{$someoneElses->id}/status", ['status' => 'Offer'])->assertNotFound();

    expect($someoneElses->fresh()->status)->toBe(ApplicationStatus::Saved)
        ->and($someoneElses->statusHistory()->count())->toBe(1);
});

it("answers an invalid body for another user's application with the same 404 as an unknown id", function () {
    $someoneElses = Application::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    $forSomeoneElses = postJson("/api/v1/applications/{$someoneElses->id}/status", ['status' => 'Hired'])
        ->assertNotFound()->json();
    $forUnknown = postJson('/api/v1/applications/'.Str::uuid().'/status', ['status' => 'Hired'])
        ->assertNotFound()->json();

    expect($forSomeoneElses)->toBe($forUnknown)
        ->and($someoneElses->statusHistory()->count())->toBe(1);
});
