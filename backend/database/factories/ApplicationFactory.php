<?php

namespace Database\Factories;

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Carbon;

/**
 * Realistic applications whose status history matches their status. After each
 * application is saved, configure() writes the path that leads to its status (for
 * Interview: Saved, Applied, Interview), so tests and the demo seeder never see an
 * application without history.
 *
 * @extends Factory<Application>
 */
class ApplicationFactory extends Factory
{
    /** The history path that leads to each status, oldest first. */
    private const PATHS = [
        'Saved' => ['Saved'],
        'Applied' => ['Saved', 'Applied'],
        'Interview' => ['Saved', 'Applied', 'Interview'],
        'Offer' => ['Saved', 'Applied', 'Interview', 'Offer'],
        'Rejected' => ['Saved', 'Applied', 'Rejected'],
        'Withdrawn' => ['Saved', 'Applied', 'Withdrawn'],
    ];

    private const COMPANIES = [
        'Grab', 'AirAsia', 'Maybank', 'CIMB', 'Petronas', 'Shopee', 'Carsome', 'iflix',
        'Axiata', 'Touch \'n Go', 'Fave', 'MoneyLion', 'Agoda', 'Intel Penang', 'Dell Cyberjaya',
    ];

    private const JOB_TITLES = [
        'Junior Backend Developer', 'Software Engineer', 'Frontend Developer', 'Full Stack Developer',
        'Data Analyst', 'QA Engineer', 'DevOps Engineer', 'Mobile Developer', 'Graduate Trainee (IT)',
    ];

    private const LOCATIONS = [
        'Kuala Lumpur', 'Petaling Jaya', 'Cyberjaya', 'Penang', 'Johor Bahru', 'Remote',
    ];

    /**
     * A Saved application with no date or interview. Use withStatus() for the others.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'company' => fake()->randomElement(self::COMPANIES),
            'job_title' => fake()->randomElement(self::JOB_TITLES),
            'location' => fake()->randomElement(self::LOCATIONS),
            'source' => fake()->optional(0.8)->randomElement(ApplicationSource::cases()),
            'status' => ApplicationStatus::Saved,
        ];
    }

    public function withStatus(ApplicationStatus $status): static
    {
        return $this->state(['status' => $status]);
    }

    public function configure(): static
    {
        return $this->afterCreating(function (Application $application) {
            $this->writeHistory($application);
        });
    }

    /**
     * Write the path for the application's status. When the path includes Applied:
     * a given date_applied fixes the day of the Applied row; otherwise the Applied
     * day is chosen in the past and copied into date_applied. Earlier steps come
     * before it, later steps after it, and nothing is dated after now.
     */
    private function writeHistory(Application $application): void
    {
        $path = self::PATHS[$application->status->value];
        $now = CarbonImmutable::now();
        $appliedIndex = array_search('Applied', $path, true);

        if ($appliedIndex === false) {
            // Saved only: one row, some time in the last month.
            $times = [$now->subDays(fake()->numberBetween(1, 30))];
        } else {
            $stepsAfter = count($path) - 1 - $appliedIndex;

            if ($application->date_applied !== null) {
                $appliedAt = CarbonImmutable::parse($application->date_applied->toDateString())->setTime(9, 0);
            } else {
                // Leave room for up to 6 days per later step before now.
                $appliedAt = $now->subDays($stepsAfter * 6 + fake()->numberBetween(1, 40))->setTime(9, 0);
                $application->date_applied = Carbon::parse($appliedAt->toDateString());
            }

            // Saved is the only step before Applied; each later step builds on the one before it.
            $times = [$appliedAt->subDays(fake()->numberBetween(1, 5)), $appliedAt];
            for ($i = $appliedIndex + 1; $i < count($path); $i++) {
                $times[] = $this->nextStep($times[$i - 1], $now);
            }
        }

        if ($application->status === ApplicationStatus::Interview && $application->interview_at === null) {
            // 10:00 in Kuala Lumpur, one to two weeks ahead.
            $application->interview_at = $now->addDays(fake()->numberBetween(1, 14))->setTime(2, 0);
        }

        // The row exists from its first step and last changed at its latest one, so
        // demo data reads consistently and lists by updated_at have a real order.
        // (Set explicitly, Eloquent keeps updated_at instead of stamping now.)
        $application->created_at = Carbon::instance($times[0]);
        $application->updated_at = Carbon::instance($times[count($times) - 1]);
        $application->saveQuietly();

        $from = null;
        foreach ($path as $i => $step) {
            $application->statusHistory()->create([
                'from_status' => $from,
                'to_status' => $step,
                'changed_at' => $times[$i],
            ]);
            $from = $step;
        }
    }

    /**
     * The step after $previous: 2 to 6 days later, or one minute later if that would be
     * in the future (a recent date_applied), so the order always holds.
     */
    private function nextStep(CarbonImmutable $previous, CarbonImmutable $now): CarbonImmutable
    {
        $daysLater = $previous->addDays(fake()->numberBetween(2, 6));

        return $daysLater->lessThanOrEqualTo($now) ? $daysLater : $previous->addMinute();
    }
}
