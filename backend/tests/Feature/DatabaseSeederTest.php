<?php

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\StatusHistory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

use function Pest\Laravel\seed;

uses(RefreshDatabase::class);

/*
 * php artisan db:seed gives the demo user a realistic, consistent set of applications
 * for the Kanban board, the table and (in Week 8) the weekly chart.
 */

it('seeds 25 consistent demo applications', function () {
    seed();

    $applications = User::where('email', 'test@example.com')->firstOrFail()
        ->applications()->with('statusHistory')->get();
    $eightWeeksAgo = now()->subWeeks(8)->startOfDay();

    expect($applications)->toHaveCount(25)
        ->and($applications->pluck('status')->unique()->values()->all())
        ->toEqualCanonicalizing(ApplicationStatus::cases())
        ->and($applications->pluck('source')->unique()->values()->all())
        ->toEqualCanonicalizing(ApplicationSource::cases())
        ->and(StatusHistory::where('changed_at', '>', now())->count())->toBe(0);

    foreach ($applications as $application) {
        /** @var Application $application */
        expect($application->statusHistory->first()?->to_status)->toBe($application->status);

        if ($application->status !== ApplicationStatus::Saved) {
            expect($application->date_applied?->greaterThanOrEqualTo($eightWeeksAgo))->toBeTrue()
                ->and($application->date_applied?->lessThanOrEqualTo(now()))->toBeTrue();
        }
    }
});
