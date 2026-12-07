<?php

use Tests\TestCase;

/*
 * Tests must never run against the development database: RefreshDatabase would
 * wipe it. Tests\TestCase checks the configured database before anything else runs.
 */

it('refuses to run tests against any database other than jobtrack_test', function () {
    expect(fn () => TestCase::ensureTestDatabase('jobtrack'))
        ->toThrow(RuntimeException::class, 'jobtrack_test');
});

it('allows the jobtrack_test database', function () {
    // Called directly: any exception fails this test.
    TestCase::ensureTestDatabase('jobtrack_test');

    expect(true)->toBeTrue(); // marks the test as having an assertion
});
