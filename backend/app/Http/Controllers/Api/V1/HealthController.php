<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;
use Throwable;

/**
 * GET /api/v1/health — reports whether the API can reach Postgres and Redis.
 *
 * Used by Docker Compose checks, CI, the deploy smoke test and uptime monitoring.
 * Responds 200 when every check passes, 503 otherwise. Failure details go to the
 * log, never to the response body, because this endpoint is public.
 */
class HealthController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $checks = [
            'database' => $this->databaseIsUp(),
            'redis' => $this->redisIsUp(),
        ];

        $healthy = ! in_array(false, $checks, true);

        return response()->json(
            [
                'status' => $healthy ? 'ok' : 'error',
                ...array_map(fn (bool $up) => $up ? 'ok' : 'error', $checks),
            ],
            $healthy ? 200 : 503,
        );
    }

    private function databaseIsUp(): bool
    {
        try {
            DB::connection()->getPdo();

            return true;
        } catch (Throwable $e) {
            $this->logFailure('database', $e);

            return false;
        }
    }

    private function redisIsUp(): bool
    {
        try {
            Redis::connection('health')->ping();

            return true;
        } catch (Throwable $e) {
            $this->logFailure('redis', $e);

            return false;
        }
    }

    private function logFailure(string $check, Throwable $e): void
    {
        Log::warning('health check failed', ['check' => $check, 'error' => $e->getMessage()]);
    }
}
