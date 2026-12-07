<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;

use function Pest\Laravel\getJson;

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
    getJson('/api/v1/health')
        ->assertOk()
        ->assertExactJson(['status' => 'ok', 'database' => 'ok', 'redis' => 'ok']);
});

it('also answers with a trailing slash', function () {
    getJson('/api/v1/health/')->assertOk();
});

it('returns 503 when the database is unreachable', function () {
    breakDatabase('port', 1);

    getJson('/api/v1/health')
        ->assertStatus(503)
        ->assertExactJson(['status' => 'error', 'database' => 'error', 'redis' => 'ok']);
});

it('returns 503 when redis is unreachable', function () {
    config(['database.redis.health.port' => 1]);
    Redis::purge('health');

    getJson('/api/v1/health')
        ->assertStatus(503)
        ->assertExactJson(['status' => 'error', 'database' => 'ok', 'redis' => 'error']);
});

it('answers within 5 seconds when redis accepts the connection but never replies', function () {
    // A listening socket we never read from: the OS completes the TCP handshake,
    // so connecting succeeds, but no reply to PING ever arrives.
    $server = stream_socket_server('tcp://127.0.0.1:0');
    $port = (int) substr((string) strrchr((string) stream_socket_get_name($server, false), ':'), 1);
    config(['database.redis.health.port' => $port]);
    Redis::purge('health');

    $start = microtime(true);
    getJson('/api/v1/health')->assertStatus(503);

    expect(microtime(true) - $start)->toBeLessThan(5);
    fclose($server);
});

it('does not expose error details', function () {
    breakDatabase('port', 1);

    getJson('/api/v1/health')
        ->assertStatus(503) // the error path must actually run, or this test proves nothing
        ->assertDontSee('SQLSTATE')
        ->assertDontSee('secret');
});

it('answers within 5 seconds when the database host does not respond', function () {
    // A non-routable address: packets are dropped, so the connection hangs instead of being refused.
    breakDatabase('host', '10.255.255.1');

    $start = microtime(true);
    getJson('/api/v1/health')->assertStatus(503);

    expect(microtime(true) - $start)->toBeLessThan(5);
});

it('runs tests against the test database', function () {
    expect(DB::connection()->getDatabaseName())->toBe('jobtrack_test');
});
