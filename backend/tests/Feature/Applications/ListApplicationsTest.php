<?php

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Models\Application;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\getJson;

uses(RefreshDatabase::class);

/*
 * GET /api/v1/applications: the caller's applications, a page at a time, with filters,
 * search and ordering (FR-07, FR-08). List items leave out the long texts and history.
 */

/** Log in a new user for this test and return them. */
function signInForList(): User
{
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    return $user;
}

/**
 * The companies in the response, in order.
 *
 * @return list<string>
 */
function companies(string $query = ''): array
{
    return getJson('/api/v1/applications'.$query)->assertOk()->json('data.*.company');
}

/**
 * Three rows with fixed, simple values, so every ordering has one obvious answer.
 * Timestamps are set after creating, so saving can't overwrite them.
 */
function orderingFixture(User $user): void
{
    $rows = [
        ['Bravo', 'Analyst', '2026-12-02 09:00', '2026-12-12 09:00', '2026-12-05'],
        ['Charlie', 'Backend Developer', '2026-12-01 09:00', '2026-12-13 09:00', null],
        ['Alpha', 'Cloud Engineer', '2026-12-03 09:00', '2026-12-11 09:00', '2026-12-04'],
    ];

    foreach ($rows as [$company, $title, $createdAt, $updatedAt, $dateApplied]) {
        Application::factory()->for($user)->create(['company' => $company, 'job_title' => $title])
            ->forceFill(['created_at' => $createdAt, 'updated_at' => $updatedAt, 'date_applied' => $dateApplied])
            ->saveQuietly();
    }
}

it("lists only the caller's applications", function () {
    $user = signInForList();
    Application::factory()->for($user)->count(3)->create();
    Application::factory()->count(2)->create(); // someone else's

    getJson('/api/v1/applications')
        ->assertOk()
        ->assertJsonCount(3, 'data')
        ->assertJsonPath('meta.total', 3);
});

it('leaves job_description, notes and history out of list items', function () {
    $user = signInForList();
    Application::factory()->for($user)->create(['job_description' => 'Long text', 'notes' => 'Private']);

    $item = getJson('/api/v1/applications')->assertOk()->json('data.0');

    expect($item)->toHaveKeys(['id', 'company', 'status', 'date_applied'])
        // One check per key: not->toContain('a', 'b') would pass if just one were missing.
        ->and($item)->not->toHaveKey('job_description')
        ->and($item)->not->toHaveKey('notes')
        ->and($item)->not->toHaveKey('status_history');
});

it('filters by status', function () {
    $user = signInForList();
    Application::factory()->for($user)->create(['company' => 'Saved Co']);
    Application::factory()->for($user)->withStatus(ApplicationStatus::Interview)->create(['company' => 'Interview Co']);

    expect(companies('?status=Interview'))->toBe(['Interview Co']);
});

it('filters by source', function () {
    $user = signInForList();
    Application::factory()->for($user)->create(['company' => 'Via LinkedIn', 'source' => ApplicationSource::LinkedIn]);
    Application::factory()->for($user)->create(['company' => 'Via referral', 'source' => ApplicationSource::Referral]);

    expect(companies('?source=Referral'))->toBe(['Via referral']);
});

it('filters by date_applied range inclusively and drops rows without a date', function () {
    $user = signInForList();
    foreach (['2026-12-01' => 'First', '2026-12-15' => 'Middle', '2026-12-31' => 'Last'] as $date => $company) {
        Application::factory()->for($user)->create(['company' => $company, 'date_applied' => $date]);
    }
    Application::factory()->for($user)->create(['company' => 'No date']);

    expect(companies('?date_from=2026-12-01&date_to=2026-12-15&ordering=date_applied'))->toBe(['First', 'Middle']);
});

it('searches company and job title case-insensitively', function () {
    $user = signInForList();
    Application::factory()->for($user)->create(['company' => 'Grab', 'job_title' => 'Data Analyst']);
    Application::factory()->for($user)->create(['company' => 'Maybank', 'job_title' => 'Backend Developer']);

    expect(companies('?search=grab'))->toBe(['Grab'])
        ->and(companies('?search=BACKEND'))->toBe(['Maybank']);
});

it('searches literally for percent, underscore and backslash', function () {
    $user = signInForList();
    foreach (['100% Tech', '1000 Tech', 'A_B', 'AxB', 'C:\\Data'] as $company) {
        Application::factory()->for($user)->create(['company' => $company, 'job_title' => 'Engineer']);
    }

    expect(companies('?search='.urlencode('%')))->toBe(['100% Tech'])
        ->and(companies('?search=_'))->toBe(['A_B'])
        ->and(companies('?search='.urlencode('\\')))->toBe(['C:\\Data']);
});

it('orders by each allowed field', function (string $ordering, array $expected) {
    orderingFixture(signInForList());

    expect(companies("?ordering={$ordering}"))->toBe($expected);
})->with([
    'company' => ['company', ['Alpha', 'Bravo', 'Charlie']],
    '-company' => ['-company', ['Charlie', 'Bravo', 'Alpha']],
    'job_title' => ['job_title', ['Bravo', 'Charlie', 'Alpha']],
    '-job_title' => ['-job_title', ['Alpha', 'Charlie', 'Bravo']],
    'created_at' => ['created_at', ['Charlie', 'Bravo', 'Alpha']],
    '-created_at' => ['-created_at', ['Alpha', 'Bravo', 'Charlie']],
    'updated_at' => ['updated_at', ['Alpha', 'Bravo', 'Charlie']],
    '-updated_at' => ['-updated_at', ['Charlie', 'Bravo', 'Alpha']],
]);

it('sorts applications without date_applied last in both directions', function () {
    orderingFixture(signInForList());

    expect(companies('?ordering=date_applied'))->toBe(['Alpha', 'Bravo', 'Charlie'])
        ->and(companies('?ordering=-date_applied'))->toBe(['Bravo', 'Alpha', 'Charlie']);
});

it('defaults to most recently updated first', function () {
    orderingFixture(signInForList());

    expect(companies())->toBe(['Charlie', 'Bravo', 'Alpha']);
});

it('paginates with 20 per page by default and per_page up to 100', function () {
    $user = signInForList();
    Application::factory()->for($user)->count(25)->create();

    getJson('/api/v1/applications')
        ->assertOk()
        ->assertJsonCount(20, 'data')
        ->assertJsonPath('meta.total', 25)
        ->assertJsonPath('meta.last_page', 2);

    getJson('/api/v1/applications?per_page=100')->assertOk()->assertJsonCount(25, 'data');
});

it('returns an empty page past the last page', function () {
    $user = signInForList();
    Application::factory()->for($user)->count(25)->create();

    getJson('/api/v1/applications?page=999')
        ->assertOk()
        ->assertJsonCount(0, 'data')
        ->assertJsonPath('meta.total', 25);
});

it('rejects bad parameters', function (string $field, string $value) {
    signInForList();

    getJson('/api/v1/applications?'.http_build_query([$field => $value]))
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor($field, 'error.fields');
})->with([
    'unknown status' => ['status', 'Hired'],
    'unknown ordering' => ['ordering', 'password'],
    'per_page 0' => ['per_page', '0'],
    'per_page 101' => ['per_page', '101'],
    'date_from not a date' => ['date_from', 'yesterday'],
    // Postgres has no year 0: without a floor this reached the query and was a 500.
    'date_from in year 0' => ['date_from', '0000-01-01'],
    'date_to in year 0' => ['date_to', '0000-01-01'],
    'search too long' => ['search', str_repeat('a', 101)],
]);

it('rejects date_to before date_from', function () {
    signInForList();

    getJson('/api/v1/applications?date_from=2026-12-15&date_to=2026-12-01')
        ->assertUnprocessable()
        ->assertJsonValidationErrorFor('date_to', 'error.fields');
});

it('treats empty filter parameters as absent', function () {
    $user = signInForList();
    Application::factory()->for($user)->count(3)->create();

    getJson('/api/v1/applications?status=&source=&search=&ordering=&date_from=&date_to=&per_page=')
        ->assertOk()
        ->assertJsonCount(3, 'data');
});

it('keeps filters in the pagination links', function () {
    $user = signInForList();
    Application::factory()->for($user)->withStatus(ApplicationStatus::Applied)->count(2)->create();

    $next = getJson('/api/v1/applications?status=Applied&per_page=1')->assertOk()->json('links.next');

    expect($next)->toContain('status=Applied')->toContain('per_page=1');
});

it('requires a token', function () {
    getJson('/api/v1/applications')->assertUnauthorized();
});
