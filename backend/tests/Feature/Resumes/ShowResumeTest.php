<?php

use App\Models\Resume;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\getJson;

uses(RefreshDatabase::class);

/*
 * GET /api/v1/resumes/{id}: one resume, with the text read from it.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('shows a resume with its text', function () {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create();
    Sanctum::actingAs($user);

    $response = getJson("/api/v1/resumes/{$resume->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $resume->id)
        ->assertJsonPath('data.raw_text', $resume->raw_text);

    expect(array_keys($response->json('data')))->toBe([
        'id', 'title', 'is_active', 'parse_status', 'parsed_data', 'raw_text', 'created_at', 'updated_at',
    ]);
});

it("returns the same 404 for another user's resume, an unknown id and a non-UUID id", function () {
    $someoneElses = Resume::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    $notFound = ['error' => ['code' => 'not_found', 'message' => 'Not found.']];

    foreach ([$someoneElses->id, (string) Str::uuid(), 'not-a-uuid'] as $id) {
        expect(getJson("/api/v1/resumes/{$id}")->assertNotFound()->json())->toBe($notFound);
    }
});
