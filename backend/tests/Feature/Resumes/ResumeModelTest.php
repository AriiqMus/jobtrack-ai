<?php

use App\Enums\ResumeParseStatus;
use App\Models\Resume;
use App\Models\User;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

/*
 * The Resume model (spec §7.2): its starting state, one active resume per user, fields
 * that can't be mass-assigned, and files that go to the configured disk.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('starts as pending, inactive and unparsed', function () {
    $resume = new Resume(['title' => 'CV', 'file_path' => 'resumes/x/y.pdf', 'raw_text' => 'text']);
    $resume->user_id = User::factory()->create()->id;
    $resume->save();

    // Both the instance in memory and the stored row.
    foreach ([$resume, $resume->fresh()] as $copy) {
        expect($copy->parse_status)->toBe(ResumeParseStatus::Pending)
            ->and($copy->is_active)->toBeFalse()
            ->and($copy->parsed_data)->toBeNull();
    }
});

it('ignores fields that must not come from input', function () {
    $resume = (new Resume)->fill([
        'user_id' => 'x', 'is_active' => true, 'parse_status' => 'Done', 'parsed_data' => ['a' => 1],
    ]);

    expect($resume->user_id)->toBeNull()
        ->and($resume->is_active)->toBeFalse()
        ->and($resume->parse_status)->toBe(ResumeParseStatus::Pending)
        ->and($resume->parsed_data)->toBeNull();
});

it('refuses a second active resume for the same user', function () {
    $user = User::factory()->create();
    Resume::factory()->for($user)->active()->create();

    // Another user's active resume and this user's inactive ones are fine.
    Resume::factory()->active()->create();
    Resume::factory()->for($user)->count(2)->create();

    // In its own transaction (a savepoint), so Postgres accepts queries after the error.
    expect(fn () => DB::transaction(fn () => Resume::factory()->for($user)->active()->create()))
        ->toThrow(UniqueConstraintViolationException::class);

    expect($user->resumes()->where('is_active', true)->count())->toBe(1);
});

it('activates a resume and deactivates the previous one', function () {
    $user = User::factory()->create();
    Resume::factory()->for($user)->active()->create();
    $next = Resume::factory()->for($user)->create();
    $someoneElses = Resume::factory()->active()->create();

    $activated = $next->activate();

    expect($activated->id)->toBe($next->id)
        ->and($activated->is_active)->toBeTrue()
        ->and($user->resumes()->where('is_active', true)->pluck('id')->all())->toBe([$next->id])
        ->and($someoneElses->fresh()->is_active)->toBeTrue();
});

it('activating the active resume changes nothing', function () {
    $resume = Resume::factory()->active()->create(['updated_at' => now()->subDay()]);
    $before = $resume->fresh()->getAttributes();

    expect($resume->activate()->is_active)->toBeTrue()
        ->and($resume->fresh()->getAttributes())->toBe($before);
});

it('activates using the stored row, not a stale copy', function () {
    $resume = Resume::factory()->create();
    $stale = Resume::query()->findOrFail($resume->id);
    $resume->delete();

    expect(fn () => $stale->activate())->toThrow(ModelNotFoundException::class);
});

it('keeps the current active resume when the one to activate is gone', function () {
    $user = User::factory()->create();
    $active = Resume::factory()->for($user)->active()->create();
    $gone = Resume::factory()->for($user)->create();
    Resume::query()->whereKey($gone->id)->delete();

    expect(fn () => $gone->activate())->toThrow(ModelNotFoundException::class)
        ->and($active->fresh()->is_active)->toBeTrue();
});

it('reads and writes files on the configured disk', function () {
    config(['filesystems.resume_disk' => 'resumes-test']);
    Storage::fake('resumes-test');

    Resume::disk()->put('x', 'y');

    Storage::disk('resumes-test')->assertExists('x');
});

it('has a file on disk when made by the factory', function () {
    $resume = Resume::factory()->create();

    expect($resume->file_path)->toStartWith("resumes/{$resume->user_id}/")
        ->and(Resume::disk()->get($resume->file_path))->toBe('%PDF-1.4 factory');
});

it('is deleted with its user', function () {
    $resume = Resume::factory()->create();

    $resume->user->delete();

    expect(Resume::query()->whereKey($resume->id)->exists())->toBeFalse();
});
