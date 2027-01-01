<?php

use App\Models\Resume;
use App\Models\User;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\deleteJson;

uses(RefreshDatabase::class);

/*
 * DELETE /api/v1/resumes/{id}: removes the resume and its file for good.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('deletes the resume and its file, and no others', function () {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create();
    $other = Resume::factory()->for($user)->create();
    Sanctum::actingAs($user);

    deleteJson("/api/v1/resumes/{$resume->id}")->assertNoContent();

    expect(Resume::query()->pluck('id')->all())->toBe([$other->id])
        ->and(Resume::disk()->allFiles())->toBe([$other->file_path]);
});

it('leaves no resume active after deleting the active one', function () {
    $user = User::factory()->create();
    $active = Resume::factory()->for($user)->active()->create();
    Resume::factory()->for($user)->create();
    Sanctum::actingAs($user);

    deleteJson("/api/v1/resumes/{$active->id}")->assertNoContent();

    expect($user->resumes()->count())->toBe(1)
        ->and($user->resumes()->where('is_active', true)->count())->toBe(0);
});

it('still answers 204 when the file cannot be deleted, and logs its path', function (Closure $delete) {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create();
    Sanctum::actingAs($user);

    $disk = Mockery::mock(FilesystemAdapter::class);
    $disk->shouldReceive('delete')->once()->with($resume->file_path)->andReturnUsing($delete);
    Storage::set(config('filesystems.resume_disk'), $disk);
    $log = Log::spy();

    deleteJson("/api/v1/resumes/{$resume->id}")->assertNoContent();

    expect(Resume::query()->count())->toBe(0);
    $log->shouldHaveReceived('warning')
        ->once()
        ->with('Resume file not deleted', ['resume_id' => $resume->id, 'path' => $resume->file_path]);
})->with([
    'delete returns false' => [fn () => false],
    'delete throws' => [fn () => throw new RuntimeException('disk offline')],
]);

it("does not delete another user's resume", function () {
    $someoneElses = Resume::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    deleteJson("/api/v1/resumes/{$someoneElses->id}")
        ->assertNotFound()
        ->assertExactJson(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);

    expect(Resume::query()->whereKey($someoneElses->id)->exists())->toBeTrue();
    Resume::disk()->assertExists($someoneElses->file_path);
});
