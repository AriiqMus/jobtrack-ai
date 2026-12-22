<?php

namespace Database\Factories;

use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\StatusHistory;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * A single history row, for tests that need to set history up by hand.
 *
 * @extends Factory<StatusHistory>
 */
class StatusHistoryFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'application_id' => Application::factory(),
            'from_status' => null,
            'to_status' => ApplicationStatus::Saved,
            'changed_at' => now(),
        ];
    }
}
