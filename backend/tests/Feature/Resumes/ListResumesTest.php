<?php

use App\Models\Resume;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\getJson;

uses(RefreshDatabase::class);

/*
 * GET /api/v1/resumes: all of the caller's resumes. Not paginated, as there are at most 10.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it("lists only the caller's resumes, newest first, without their text", function () {
    $user = User::factory()->create();
    $middle = Resume::factory()->for($user)->active()->create(['created_at' => now()->subDays(2)]);
    $oldest = Resume::factory()->for($user)->create(['created_at' => now()->subDays(3)]);
    $newest = Resume::factory()->for($user)->create(['created_at' => now()->subDay()]);
    Resume::factory()->create(); // someone else's
    Sanctum::actingAs($user);

    $response = getJson('/api/v1/resumes')->assertOk();

    expect($response->json('data.*.id'))->toBe([$newest->id, $middle->id, $oldest->id])
        ->and($response->json('data.*.is_active'))->toBe([false, true, false])
        ->and(array_keys($response->json('data.0')))->toBe([
            'id', 'title', 'is_active', 'parse_status', 'parsed_data', 'created_at', 'updated_at',
        ]);
});

it('returns an empty list when there are none', function () {
    Sanctum::actingAs(User::factory()->create());

    getJson('/api/v1/resumes')->assertOk()->assertExactJson(['data' => []]);
});
