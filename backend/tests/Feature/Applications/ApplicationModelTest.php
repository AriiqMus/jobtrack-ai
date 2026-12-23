<?php

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\StatusHistory;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

use function Pest\Laravel\travel;
use function Pest\Laravel\travelTo;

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

it('dates a factory application from its first to its last history row', function (ApplicationStatus $status) {
    // Otherwise demo data says "created today" beside "Saved 5 weeks ago", and every
    // seeded row shares one updated_at, so the default list order means nothing.
    $application = Application::factory()->withStatus($status)->create()->fresh();
    $times = $application->statusHistory->map(fn (StatusHistory $row) => $row->changed_at->getTimestamp());

    expect($application->created_at->getTimestamp())->toBe($times->min())
        ->and($application->updated_at->getTimestamp())->toBe($times->max());
})->with([ApplicationStatus::Saved, ApplicationStatus::Offer]);

it('stores interview_at in UTC', function () {
    $application = Application::factory()->create(['interview_at' => '2027-01-05T10:00:00+08:00']);

    // Read the raw column, bypassing the model, to see what Postgres actually holds.
    $raw = DB::table('applications')->where('id', $application->id)->value('interview_at');

    expect(CarbonImmutable::parse($raw)->utc()->toDateTimeString())->toBe('2027-01-05 02:00:00')
        ->and($application->fresh()->interview_at->toIso8601String())->toBe('2027-01-05T02:00:00+00:00');
});

/*
 * createFor() and changeStatus(): every status write goes through these two methods,
 * so every change, including the first, leaves exactly one history row (FR-06).
 */

/**
 * The history as [from, to] pairs, newest first.
 *
 * @return list<array{0: ?string, 1: string}>
 */
function historyPairs(Application $application): array
{
    return $application->statusHistory()->get()
        ->map(fn (StatusHistory $row) => [$row->from_status?->value, $row->to_status->value])
        ->all();
}

it('creates with a first history row from null', function () {
    $user = User::factory()->create();

    $application = Application::createFor($user, ['company' => 'Grab', 'job_title' => 'Backend Developer']);

    expect($application->status)->toBe(ApplicationStatus::Saved)
        ->and($application->user_id)->toBe($user->id)
        ->and(historyPairs($application))->toBe([[null, 'Saved']]);
});

it('returns every column, with unsent ones as null', function () {
    $application = Application::createFor(User::factory()->create(), ['company' => 'Grab', 'job_title' => 'Backend Developer']);

    expect($application->getAttributes())->toHaveKeys(['job_description', 'notes', 'date_applied', 'created_at'])
        ->and($application->notes)->toBeNull();
});

it('treats a null status as Saved', function () {
    $application = Application::createFor(User::factory()->create(), [
        'company' => 'Grab', 'job_title' => 'Backend Developer', 'status' => null,
    ]);

    expect($application->status)->toBe(ApplicationStatus::Saved)
        ->and(historyPairs($application))->toBe([[null, 'Saved']]);
});

it('uses the Kuala Lumpur date for date_applied', function () {
    // 17:30 UTC on the 9th is 01:30 on the 10th in Kuala Lumpur (UTC+8).
    travelTo(CarbonImmutable::parse('2027-01-09 17:30:00', 'UTC'));
    $user = User::factory()->create();

    $created = Application::createFor($user, ['company' => 'Grab', 'job_title' => 'Backend Developer', 'status' => 'Applied']);
    $moved = Application::factory()->for($user)->create();
    $moved->changeStatus(ApplicationStatus::Applied);

    expect($created->date_applied->toDateString())->toBe('2027-01-10')
        ->and($moved->date_applied->toDateString())->toBe('2027-01-10');
});

it('keeps an explicit date_applied on create', function () {
    $application = Application::createFor(User::factory()->create(), [
        'company' => 'Grab', 'job_title' => 'Backend Developer', 'status' => ApplicationStatus::Applied, 'date_applied' => '2026-12-01',
    ]);

    expect($application->date_applied->toDateString())->toBe('2026-12-01');
});

it('changes status and writes one history row', function () {
    $application = Application::factory()->create();

    $changed = $application->changeStatus(ApplicationStatus::Applied);

    expect($changed)->toBeTrue()
        ->and($application->status)->toBe(ApplicationStatus::Applied)
        ->and($application->fresh()->status)->toBe(ApplicationStatus::Applied)
        ->and(historyPairs($application))->toBe([['Saved', 'Applied'], [null, 'Saved']]);
});

it('does nothing when the status is the same', function () {
    $application = Application::factory()->withStatus(ApplicationStatus::Applied)->create()->fresh();
    $updatedAt = $application->updated_at;
    travel(5)->minutes();

    $changed = $application->changeStatus(ApplicationStatus::Applied);

    expect($changed)->toBeFalse()
        ->and($application->statusHistory()->count())->toBe(2)
        ->and($application->fresh()->updated_at->equalTo($updatedAt))->toBeTrue();
});

it('fills an empty date_applied when moving to Applied but keeps an existing one', function (?string $existing, string $expected) {
    travelTo(CarbonImmutable::parse('2027-01-10 03:00:00', 'UTC'));
    $application = Application::factory()->create(['date_applied' => $existing]);

    $application->changeStatus(ApplicationStatus::Applied);

    expect($application->fresh()->date_applied->toDateString())->toBe($expected);
})->with([
    'empty' => [null, '2027-01-10'],
    'already set' => ['2026-12-20', '2026-12-20'],
]);

it('allows moving back from Rejected', function () {
    $application = Application::factory()->withStatus(ApplicationStatus::Rejected)->create();

    expect($application->changeStatus(ApplicationStatus::Interview))->toBeTrue()
        ->and(historyPairs($application)[0])->toBe(['Rejected', 'Interview']);
});

it('uses the stored status as from even if the model is stale', function () {
    $id = Application::factory()->create()->id;
    $a = Application::findOrFail($id);
    $b = Application::findOrFail($id); // still thinks the status is Saved

    $a->changeStatus(ApplicationStatus::Interview);
    $b->changeStatus(ApplicationStatus::Offer);

    expect(historyPairs($a)[0])->toBe(['Interview', 'Offer'])
        ->and($b->status)->toBe(ApplicationStatus::Offer);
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
