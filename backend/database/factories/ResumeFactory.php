<?php

namespace Database\Factories;

use App\Models\Resume;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * An inactive resume with a small placeholder file on the resume disk. Tests that use it
 * must call Storage::fake(config('filesystems.resume_disk')) first, or the file goes to
 * the real folder.
 *
 * @extends Factory<Resume>
 */
class ResumeFactory extends Factory
{
    private const TITLES = [
        'Backend Developer CV', 'Software Engineer CV', 'General Resume', 'Internship Resume',
    ];

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'title' => fake()->randomElement(self::TITLES),
            'file_path' => fn (array $attributes) => "resumes/{$attributes['user_id']}/".Str::uuid().'.pdf',
            // Over the 200 letters and digits that an uploaded resume must have.
            'raw_text' => fake()->name()."\n".str_repeat("Built REST APIs in PHP and Laravel with PostgreSQL.\n", 6),
        ];
    }

    public function active(): static
    {
        return $this->state(['is_active' => true]);
    }

    public function configure(): static
    {
        return $this->afterCreating(function (Resume $resume) {
            Resume::disk()->put($resume->file_path, '%PDF-1.4 factory');
        });
    }
}
