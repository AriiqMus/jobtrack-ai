<?php

namespace Database\Seeders;

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /** How many demo applications to create in each status (25 in total). */
    private const DEMO_COUNTS = [
        'Saved' => 6,
        'Applied' => 7,
        'Interview' => 5,
        'Offer' => 2,
        'Rejected' => 3,
        'Withdrawn' => 2,
    ];

    /**
     * A demo user (test@example.com / password) with 25 applications across every
     * status and source, applied for over the last eight weeks. Run it on an empty
     * database: php artisan migrate:fresh --seed.
     */
    public function run(): void
    {
        $user = User::factory()->create([
            'full_name' => 'Test User',
            'email' => 'test@example.com',
        ]);

        $sources = ApplicationSource::cases();
        $i = 0;

        foreach (self::DEMO_COUNTS as $status => $count) {
            for ($n = 0; $n < $count; $n++, $i++) {
                $attributes = ['source' => $sources[$i % count($sources)]];

                if ($status !== 'Saved') {
                    // 2 to 54 days ago, spread out. Never today: the factory dates the
                    // Applied step 09:00 UTC on this day, which could still be ahead of now.
                    $attributes['date_applied'] = now()->subDays(2 + ($i * 13) % 53)->toDateString();
                }

                Application::factory()
                    ->for($user)
                    ->withStatus(ApplicationStatus::from($status))
                    ->create($attributes);
            }
        }
    }
}
