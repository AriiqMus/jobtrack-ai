<?php

use App\Models\Application;
use Illuminate\Foundation\Testing\RefreshDatabase;

use function Pest\Laravel\json;

uses(RefreshDatabase::class);

/*
 * Every applications endpoint needs a token. This guards against a route being moved
 * outside the auth:sanctum group by a later edit.
 */

it('requires a token on every applications endpoint', function (string $method, string $path) {
    $application = Application::factory()->create();

    json($method, str_replace('{id}', $application->id, $path), ['status' => 'Applied'])
        ->assertUnauthorized()
        ->assertJsonPath('error.code', 'unauthenticated');
})->with([
    'list' => ['GET', '/api/v1/applications'],
    'create' => ['POST', '/api/v1/applications'],
    'show' => ['GET', '/api/v1/applications/{id}'],
    'edit' => ['PATCH', '/api/v1/applications/{id}'],
    'delete' => ['DELETE', '/api/v1/applications/{id}'],
    'change status' => ['POST', '/api/v1/applications/{id}/status'],
]);
