<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

use function Pest\Laravel\call;
use function Pest\Laravel\get;
use function Pest\Laravel\getJson;
use function Pest\Laravel\postJson;

/*
 * Every error under /api uses one shape (spec §8.2):
 * {"error": {"code": "...", "message": "...", "fields": {...}}}
 *
 * The routes below exist only inside these tests, to trigger each kind of error.
 */

beforeEach(function () {
    Route::middleware('api')->prefix('api/_test')->group(function () {
        Route::get('500', fn () => throw new RuntimeException('secret detail'));
        Route::get('403', fn () => abort(403));
        Route::post('422', fn (Request $request) => $request->validate(['name' => 'required']));
        Route::get('auth', fn () => 'ok')->middleware('auth:sanctum');
    });
});

it('returns not_found for an unknown api route', function () {
    getJson('/api/v1/nope')
        ->assertNotFound()
        ->assertExactJson(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);
});

it('returns validation_error with fields', function () {
    postJson('/api/_test/422', [])
        ->assertUnprocessable()
        ->assertJsonPath('error.code', 'validation_error')
        ->assertJsonPath('error.message', 'The given data was invalid.')
        ->assertJsonStructure(['error' => ['code', 'message', 'fields' => ['name']]]);
});

it('returns unauthenticated for a guest', function () {
    getJson('/api/_test/auth')
        ->assertUnauthorized()
        ->assertExactJson(['error' => ['code' => 'unauthenticated', 'message' => 'Unauthenticated.']]);
});

it('returns json 401 for a guest that sends no Accept header', function () {
    get('/api/_test/auth')
        ->assertUnauthorized()
        ->assertHeader('Content-Type', 'application/json')
        ->assertJsonPath('error.code', 'unauthenticated');
});

it('returns forbidden', function () {
    getJson('/api/_test/403')
        ->assertForbidden()
        ->assertExactJson(['error' => ['code' => 'forbidden', 'message' => 'Forbidden.']]);
});

it('returns method_not_allowed', function () {
    postJson('/api/_test/403')
        ->assertStatus(405)
        ->assertJsonPath('error.code', 'method_not_allowed');
});

it('hides exception details when debug is off', function () {
    config(['app.debug' => false]);

    getJson('/api/_test/500')
        ->assertStatus(500)
        ->assertExactJson(['error' => ['code' => 'server_error', 'message' => 'Server error.']]);
});

it('leaves non-api routes to laravel', function () {
    get('/nope')->assertNotFound()->assertDontSee('"error"', false);
});

// PHP drops a body over post_max_size (10 MB), so Laravel refuses it before any route runs.
it('answers an over-size resume upload with the 2 MB message', function () {
    call('POST', '/api/v1/resumes', server: ['CONTENT_LENGTH' => PHP_INT_MAX, 'HTTP_ACCEPT' => 'application/json'])
        ->assertUnprocessable()
        ->assertExactJson(['error' => [
            'code' => 'validation_error',
            'message' => 'The given data was invalid.',
            'fields' => ['file' => ['The resume must be a PDF of at most 2 MB.']],
        ]]);
});

it('keeps 413 for an over-size body on other routes', function () {
    call('POST', '/api/v1/applications', server: ['CONTENT_LENGTH' => PHP_INT_MAX, 'HTTP_ACCEPT' => 'application/json'])
        ->assertStatus(413)
        ->assertJsonPath('error.code', 'http_error');
});
