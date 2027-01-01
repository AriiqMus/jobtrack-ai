<?php

use App\Models\Resume;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\postJson;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/resumes/{id}/activate: make this the active resume in place of the current one.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('activates a resume and deactivates the previous one', function () {
    $user = User::factory()->create();
    Resume::factory()->for($user)->active()->create();
    $next = Resume::factory()->for($user)->create();
    Sanctum::actingAs($user);

    postJson("/api/v1/resumes/{$next->id}/activate")
        ->assertOk()
        ->assertJsonPath('data.id', $next->id)
        ->assertJsonPath('data.is_active', true)
        ->assertJsonPath('data.raw_text', $next->raw_text);

    expect($user->resumes()->where('is_active', true)->pluck('id')->all())->toBe([$next->id]);
});

it('returns the active resume unchanged when it is activated again', function () {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->active()->create(['updated_at' => now()->subDay()]);
    Sanctum::actingAs($user);

    postJson("/api/v1/resumes/{$resume->id}/activate")
        ->assertOk()
        ->assertJsonPath('data.is_active', true)
        ->assertJsonPath('data.updated_at', $resume->fresh()->updated_at->toIso8601String());

    expect($resume->fresh()->updated_at->isYesterday())->toBeTrue();
});

it("returns 404 for another user's resume and leaves theirs untouched", function () {
    $owner = User::factory()->create();
    $active = Resume::factory()->for($owner)->active()->create();
    $inactive = Resume::factory()->for($owner)->create();
    Sanctum::actingAs(User::factory()->create());

    postJson("/api/v1/resumes/{$inactive->id}/activate")
        ->assertNotFound()
        ->assertExactJson(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);

    expect($active->fresh()->is_active)->toBeTrue()
        ->and($inactive->fresh()->is_active)->toBeFalse();
});

it('returns 404 when the resume is deleted while the request waits for the lock', function () {
    $user = User::factory()->create();
    $active = Resume::factory()->for($user)->active()->create();
    $resume = Resume::factory()->for($user)->create();
    Sanctum::actingAs($user);

    // Another request deletes it after this one has loaded it.
    DB::listen(function (QueryExecuted $query) use ($resume) {
        if (str_contains($query->sql, 'for update')) {
            Resume::query()->whereKey($resume->id)->delete();
        }
    });

    postJson("/api/v1/resumes/{$resume->id}/activate")
        ->assertNotFound()
        ->assertExactJson(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);

    expect($active->fresh()->is_active)->toBeTrue();
});
