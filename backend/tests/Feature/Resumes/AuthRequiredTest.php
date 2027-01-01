<?php

use App\Models\Resume;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;

use function Pest\Laravel\json;

uses(RefreshDatabase::class);

/*
 * Every resumes endpoint needs a token. This guards against a route being moved outside
 * the auth:sanctum group by a later edit.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('requires a token on every resumes endpoint', function (string $method, string $path) {
    $resume = Resume::factory()->create();

    json($method, str_replace('{id}', $resume->id, $path))
        ->assertUnauthorized()
        ->assertJsonPath('error.code', 'unauthenticated');

    expect($resume->fresh())->not->toBeNull();
})->with([
    'list' => ['GET', '/api/v1/resumes'],
    'upload' => ['POST', '/api/v1/resumes'],
    'show' => ['GET', '/api/v1/resumes/{id}'],
    'download' => ['GET', '/api/v1/resumes/{id}/file'],
    'activate' => ['POST', '/api/v1/resumes/{id}/activate'],
    'delete' => ['DELETE', '/api/v1/resumes/{id}'],
]);
