<?php

use App\Models\Application;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\postJson;
use function Pest\Laravel\travelTo;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/applications: create an application for the logged-in user. It starts
 * as Saved unless a status is sent, and always has its first history row.
 */

/**
 * The smallest valid body, plus overrides.
 *
 * @param  array<string, mixed>  $overrides
 * @return array<string, mixed>
 */
function newApplication(array $overrides = []): array
{
    return array_merge(['company' => 'Grab', 'job_title' => 'Backend Developer'], $overrides);
}

/** Log in a new user for this test and return them. */
function signInForCreate(): User
{
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    return $user;
}

it('creates a Saved application with one history row', function () {
    $user = signInForCreate();
    $response = postJson('/api/v1/applications', newApplication())
        ->assertCreated()
        ->assertJsonPath('data.company', 'Grab')
        ->assertJsonPath('data.status', 'Saved')
        ->assertJsonCount(1, 'data.status_history')
        ->assertJsonPath('data.status_history.0.from_status', null)
        ->assertJsonPath('data.status_history.0.to_status', 'Saved');

    expect(Application::findOrFail($response->json('data.id'))->user_id)->toBe($user->id);
});

it('creates as Applied with the Kuala Lumpur date', function () {
    signInForCreate();
    // 17:30 UTC on the 9th is already the 10th in Kuala Lumpur.
    travelTo(CarbonImmutable::parse('2027-01-09 17:30:00', 'UTC'));

    postJson('/api/v1/applications', newApplication(['status' => 'Applied']))
        ->assertCreated()
        ->assertJsonPath('data.status', 'Applied')
        ->assertJsonPath('data.date_applied', '2027-01-10');
});

it('treats status null as Saved', function () {
    signInForCreate();
    postJson('/api/v1/applications', newApplication(['status' => null]))
        ->assertCreated()
        ->assertJsonPath('data.status', 'Saved');
});

it('returns every field, with unsent ones as null', function () {
    signInForCreate();
    $response = postJson('/api/v1/applications', newApplication())
        ->assertCreated()
        ->assertJsonPath('data.job_description', null)
        ->assertJsonPath('data.notes', null);

    expect($response->json('data'))->toHaveKeys([
        'id', 'company', 'job_title', 'location', 'job_url', 'source', 'salary_min', 'salary_max',
        'status', 'date_applied', 'interview_at', 'job_description', 'notes', 'created_at', 'updated_at',
    ]);
});

it('ignores user_id in the body', function () {
    $user = signInForCreate();
    $other = User::factory()->create();

    $response = postJson('/api/v1/applications', newApplication(['user_id' => $other->id]))->assertCreated();

    expect(Application::findOrFail($response->json('data.id'))->user_id)->toBe($user->id);
});

it('compares numeric-string salaries as numbers', function () {
    signInForCreate();
    postJson('/api/v1/applications', newApplication(['salary_min' => '5000', 'salary_max' => '4000']))
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('salary_max', 'error.fields');

    // As strings, "900" sorts after "1000"; as numbers it is smaller, so this is valid.
    postJson('/api/v1/applications', newApplication(['salary_min' => '900', 'salary_max' => '1000']))
        ->assertCreated();
});

it('validates the fields', function (array $body, string $field) {
    signInForCreate();
    postJson('/api/v1/applications', $body)
        ->assertUnprocessable()
        ->assertJsonPath('error.code', 'validation_error')
        ->assertJsonValidationErrorFor($field, 'error.fields');
})->with([
    'missing company' => [['job_title' => 'Backend Developer'], 'company'],
    'missing job_title' => [['company' => 'Grab'], 'job_title'],
    'company too long' => [newApplication(['company' => str_repeat('a', 151)]), 'company'],
    'ftp job_url' => [newApplication(['job_url' => 'ftp://x.com']), 'job_url'],
    'job_url not a url' => [newApplication(['job_url' => 'not a url']), 'job_url'],
    'source wrong case' => [newApplication(['source' => 'linkedin']), 'source'],
    'unknown status' => [newApplication(['status' => 'Hired']), 'status'],
    'negative salary_min' => [newApplication(['salary_min' => -1]), 'salary_min'],
    'salary_max too big' => [newApplication(['salary_max' => 1000001]), 'salary_max'],
    'salary_max below salary_min' => [newApplication(['salary_min' => 5000, 'salary_max' => 4000]), 'salary_max'],
    'date_applied not Y-m-d' => [newApplication(['date_applied' => '10/01/2027']), 'date_applied'],
    'job_description too long' => [newApplication(['job_description' => str_repeat('a', 20001)]), 'job_description'],
    'notes too long' => [newApplication(['notes' => str_repeat('a', 10001)]), 'notes'],
]);

it('accepts salary_max alone', function () {
    signInForCreate();
    postJson('/api/v1/applications', newApplication(['salary_max' => 5000]))
        ->assertCreated()
        ->assertJsonPath('data.salary_max', 5000);
});

it('rejects a whitespace-only company', function () {
    signInForCreate();
    postJson('/api/v1/applications', newApplication(['company' => '   ']))
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('company', 'error.fields');
});

it('rejects an interview time without a timezone offset', function () {
    signInForCreate();
    postJson('/api/v1/applications', newApplication(['interview_at' => '2027-01-05T10:00']))
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('interview_at', 'error.fields');

    postJson('/api/v1/applications', newApplication(['interview_at' => '2027-01-05T10:00:00+08:00']))
        ->assertCreated()
        ->assertJsonPath('data.interview_at', '2027-01-05T02:00:00+00:00');
});

it('rejects a date_applied before 1900 instead of failing in the database', function () {
    // Postgres has no year 0, so this used to reach the insert and be a 500.
    signInForCreate();

    postJson('/api/v1/applications', newApplication(['date_applied' => '0000-01-01']))
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('date_applied', 'error.fields');
});
