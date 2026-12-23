<?php

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\StatusHistory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\deleteJson;

uses(RefreshDatabase::class);

/*
 * DELETE /api/v1/applications/{id}: removes the application for good, with its history.
 */

it('deletes the application and its history', function () {
    $user = User::factory()->create();
    $application = Application::factory()->for($user)->withStatus(ApplicationStatus::Interview)->create();
    Sanctum::actingAs($user);

    deleteJson("/api/v1/applications/{$application->id}")->assertNoContent();

    expect(Application::count())->toBe(0)
        ->and(StatusHistory::count())->toBe(0);
});

it("does not delete another user's application", function () {
    $someoneElses = Application::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    deleteJson("/api/v1/applications/{$someoneElses->id}")->assertNotFound();

    expect(Application::whereKey($someoneElses->id)->exists())->toBeTrue();
});

it("returns the same 404 for another user's application and an unknown id", function () {
    $someoneElses = Application::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    $notFound = ['error' => ['code' => 'not_found', 'message' => 'Not found.']];

    expect(deleteJson("/api/v1/applications/{$someoneElses->id}")->assertNotFound()->json())->toBe($notFound)
        ->and(deleteJson('/api/v1/applications/'.Str::uuid())->assertNotFound()->json())->toBe($notFound);
});
