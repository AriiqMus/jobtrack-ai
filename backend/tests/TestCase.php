<?php

namespace Tests;

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /** The only database tests may use. phpunit.xml selects it. */
    public const TEST_DATABASE = 'jobtrack_test';

    /**
     * Boot the app, then refuse to continue unless it points at the test database.
     *
     * This runs before traits such as RefreshDatabase touch the database, so a shell
     * variable, a stale config cache (php artisan config:cache) or a misconfigured
     * container cannot make the test suite wipe development data.
     */
    public function createApplication(): Application
    {
        $app = parent::createApplication();

        $connection = $app['config']->get('database.default');
        self::ensureTestDatabase((string) $app['config']->get("database.connections.$connection.database"));

        return $app;
    }

    public static function ensureTestDatabase(string $database): void
    {
        if ($database !== self::TEST_DATABASE) {
            throw new RuntimeException(sprintf(
                'Refusing to run tests against database "%s": tests must use "%s". '
                .'Check phpunit.xml, your shell environment, and run "php artisan config:clear".',
                $database,
                self::TEST_DATABASE,
            ));
        }
    }
}
