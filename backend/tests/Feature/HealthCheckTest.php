<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;

/*
 * GET /api/v1/health reports whether the API can reach its dependencies.
 * These tests use real connections: "down" means pointing a connection at a
 * port where nothing listens, not mocking the facade.
 */

/** Point the default database connection somewhere else and drop the open connection. */
function breakDatabase(string $key, mixed $value): void
{
    config(["database.connections.pgsql.$key" => $value]);
    DB::purge('pgsql');
}

it('reports ok when database and redis are reachable', function () {
    $this->getJson('/api/v1/health')
        ->assertOk()
        ->assertExactJson(['status' => 'ok', 'database' => 'ok', 'redis' => 'ok']);
});

it('also answers with a trailing slash', function () {
    $this->getJson('/api/v1/health/')->assertOk();
});

it('returns 503 when the database is unreachable', function () {
    breakDatabase('port', 1);

    $this->getJson('/api/v1/health')
        ->assertStatus(503)
        ->assertExactJson(['status' => 'error', 'database' => 'error', 'redis' => 'ok']);
});

it('returns 503 when redis is unreachable', function () {
    config(['database.redis.default.port' => 1]);
    Redis::purge('default');

    $this->getJson('/api/v1/health')
        ->assertStatus(503)
        ->assertExactJson(['status' => 'error', 'database' => 'ok', 'redis' => 'error']);
});

it('does not expose error details', function () {
    breakDatabase('port', 1);

    $this->getJson('/api/v1/health')
        ->assertStatus(503) // the error path must actually run, or this test proves nothing
        ->assertDontSee('SQLSTATE')
        ->assertDontSee('secret');
});

it('answers within 5 seconds when the database host does not respond', function () {
    // A non-routable address: packets are dropped, so the connection hangs instead of being refused.
    breakDatabase('host', '10.255.255.1');

    $start = microtime(true);
    $this->getJson('/api/v1/health')->assertStatus(503);

    expect(microtime(true) - $start)->toBeLessThan(5);
});

it('runs tests against the test database', function () {
    expect(DB::connection()->getDatabaseName())->toBe('jobtrack_test');
});
