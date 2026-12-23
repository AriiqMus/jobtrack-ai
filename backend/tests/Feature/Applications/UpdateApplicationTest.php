<?php

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\patchJson;

uses(RefreshDatabase::class);

/*
 * PATCH /api/v1/applications/{id}: change any field except status; only the fields
 * sent change. Ownership is checked before validation, so someone else's application
 * is a 404 whatever the body (ADR 0009).
 */

/** A Saved application owned by a new, logged-in user. */
function ownApplication(array $attributes = []): Application
{
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    return Application::factory()->for($user)->create($attributes);
}

it('updates only the fields sent', function () {
    $application = ownApplication(['company' => 'Grab', 'notes' => 'old']);

    patchJson("/api/v1/applications/{$application->id}", ['notes' => 'Second round on Friday.'])
        ->assertOk()
        ->assertJsonPath('data.notes', 'Second round on Friday.')
        ->assertJsonPath('data.company', 'Grab');

    expect($application->fresh()->company)->toBe('Grab');
});

it('clears an optional field with null', function () {
    $application = ownApplication(['location' => 'Penang']);

    patchJson("/api/v1/applications/{$application->id}", ['location' => null])
        ->assertOk()
        ->assertJsonPath('data.location', null);
});

it('refuses a status change', function (?string $status) {
    $application = ownApplication();

    $response = patchJson("/api/v1/applications/{$application->id}", ['status' => $status])
        ->assertUnprocessable();

    expect($response->json('error.fields.status.0'))->toBe('Change the status with POST /applications/{id}/status.')
        ->and($application->fresh()->status)->toBe(ApplicationStatus::Saved)
        ->and($application->statusHistory()->count())->toBe(1);
})->with(['a status' => 'Offer', 'null' => null]);

it('refuses to clear a required field', function () {
    $application = ownApplication(['company' => 'Grab']);

    patchJson("/api/v1/applications/{$application->id}", ['company' => null])
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('company', 'error.fields');

    expect($application->fresh()->company)->toBe('Grab');
});

it('checks salary_max against the stored salary_min', function () {
    $application = ownApplication(['salary_min' => 5000]);

    patchJson("/api/v1/applications/{$application->id}", ['salary_max' => 4000])
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('salary_max', 'error.fields');

    // Clearing salary_min in the same request removes the conflict.
    patchJson("/api/v1/applications/{$application->id}", ['salary_min' => null, 'salary_max' => 4000])
        ->assertOk()
        ->assertJsonPath('data.salary_min', null)
        ->assertJsonPath('data.salary_max', 4000);
});

it('compares numeric-string salaries as numbers', function () {
    $application = ownApplication();

    patchJson("/api/v1/applications/{$application->id}", ['salary_min' => '5000', 'salary_max' => '4000'])
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('salary_max', 'error.fields');

    patchJson("/api/v1/applications/{$application->id}", ['salary_min' => '900', 'salary_max' => '1000'])
        ->assertOk();
});

it('stores an edited interview_at in UTC', function () {
    $application = ownApplication();

    patchJson("/api/v1/applications/{$application->id}", ['interview_at' => '2027-01-05T10:00:00+08:00'])
        ->assertOk()
        ->assertJsonPath('data.interview_at', '2027-01-05T02:00:00+00:00');

    $raw = DB::table('applications')->where('id', $application->id)->value('interview_at');
    expect(CarbonImmutable::parse($raw)->utc()->toDateTimeString())->toBe('2027-01-05 02:00:00');
});

it("does not update another user's application", function () {
    $someoneElses = Application::factory()->create(['company' => 'Grab']);
    Sanctum::actingAs(User::factory()->create());

    patchJson("/api/v1/applications/{$someoneElses->id}", ['company' => 'Hacked'])->assertNotFound();

    expect($someoneElses->fresh()->company)->toBe('Grab');
});

it("answers an invalid body for another user's application with the same 404 as an unknown id", function () {
    $someoneElses = Application::factory()->create();
    Sanctum::actingAs(User::factory()->create());
    $invalid = ['company' => null, 'status' => 'Offer', 'salary_min' => -1];

    $forSomeoneElses = patchJson("/api/v1/applications/{$someoneElses->id}", $invalid)->assertNotFound()->json();
    $forUnknown = patchJson('/api/v1/applications/'.Str::uuid(), $invalid)->assertNotFound()->json();

    expect($forSomeoneElses)->toBe($forUnknown);
});

it('rejects a date_applied before 1900 on edit', function () {
    $application = ownApplication();

    patchJson("/api/v1/applications/{$application->id}", ['date_applied' => '0000-01-01'])
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('date_applied', 'error.fields');
});
