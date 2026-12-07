<?php

use Illuminate\Testing\TestResponse;
use Symfony\Component\HttpFoundation\Response;

use function Pest\Laravel\call;

/*
 * Only the frontend (FRONTEND_URL) may call the API from a browser (spec §12.2).
 * Browsers send an OPTIONS "preflight" request first and compare Access-Control-Allow-Origin
 * with their own origin: if it doesn't match, the browser blocks the response.
 */

/**
 * Simulate a browser's preflight request from the given website.
 *
 * @return TestResponse<Response>
 */
function preflightFrom(string $origin): TestResponse
{
    return call('OPTIONS', '/api/v1/auth/login', server: [
        'HTTP_ORIGIN' => $origin,
        'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
    ]);
}

it('allows the frontend origin', function () {
    preflightFrom('http://localhost:5173')
        ->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
});

it('does not allow other origins', function () {
    // With a single allowed origin, the header always names the frontend, so a browser on
    // another site sees a mismatch and blocks the response. It must never echo the caller back.
    $allowed = preflightFrom('https://evil.example')->headers->get('Access-Control-Allow-Origin');

    expect($allowed)->toBe('http://localhost:5173');
});
