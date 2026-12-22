<?php

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\StatusHistory;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

/*
 * The Application and StatusHistory models (spec §7.2): enum casts, ownership that
 * can't be mass-assigned, a factory with consistent history, and cascade deletes.
 */

it('casts status and source to enums', function () {
    $application = Application::factory()->create(['source' => ApplicationSource::CompanySite])->fresh();

    expect($application->status)->toBe(ApplicationStatus::Saved)
        ->and($application->source)->toBe(ApplicationSource::CompanySite);
});

it('ignores user_id in fill', function () {
    expect((new Application)->fill(['user_id' => 'x'])->user_id)->toBeNull();
});

it('writes the history path for the factory status', function () {
    $application = Application::factory()->withStatus(ApplicationStatus::Interview)->create()->fresh();

    $path = $application->statusHistory
        ->map(fn (StatusHistory $row) => [$row->from_status?->value, $row->to_status->value])
        ->all();

    expect($path)->toBe([['Applied', 'Interview'], ['Saved', 'Applied'], [null, 'Saved']])
        ->and($application->date_applied)->not->toBeNull()
        ->and($application->interview_at)->not->toBeNull();
});

it('dates the Applied history row on a given date_applied', function () {
    $application = Application::factory()
        ->withStatus(ApplicationStatus::Offer)
        ->create(['date_applied' => '2026-11-03'])
        ->fresh();

    // Keyed by status; the factory path for Offer is Saved, Applied, Interview, Offer.
    $at = $application->statusHistory->mapWithKeys(
        fn (StatusHistory $row) => [$row->to_status->value => $row->changed_at]
    );

    expect($at['Applied']->toDateString())->toBe('2026-11-03')
        ->and($at['Saved']->lessThan($at['Applied']))->toBeTrue()
        ->and($at['Interview']->greaterThan($at['Applied']))->toBeTrue()
        ->and($at['Offer']->greaterThan($at['Interview']))->toBeTrue()
        ->and($application->date_applied->toDateString())->toBe('2026-11-03');
});

it('stores interview_at in UTC', function () {
    $application = Application::factory()->create(['interview_at' => '2027-01-05T10:00:00+08:00']);

    // Read the raw column, bypassing the model, to see what Postgres actually holds.
    $raw = DB::table('applications')->where('id', $application->id)->value('interview_at');

    expect(CarbonImmutable::parse($raw)->utc()->toDateTimeString())->toBe('2027-01-05 02:00:00')
        ->and($application->fresh()->interview_at->toIso8601String())->toBe('2027-01-05T02:00:00+00:00');
});

it('deletes history with the application', function () {
    $application = Application::factory()->withStatus(ApplicationStatus::Applied)->create();

    $application->delete();

    expect(StatusHistory::count())->toBe(0);
});

it('deletes applications with their user', function () {
    $user = User::factory()->create();
    Application::factory()->for($user)->create();

    $user->delete();

    expect(Application::count())->toBe(0);
});
