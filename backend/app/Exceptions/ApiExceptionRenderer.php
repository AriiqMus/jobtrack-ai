<?php

namespace App\Exceptions;

use App\Http\Requests\Resumes\StoreResumeRequest;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\Exceptions\PostTooLargeException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * Turns every exception on an /api route into the one error shape from spec §8.2:
 *
 *     {"error": {"code": "not_found", "message": "Not found.", "fields": {...}}}
 *
 * Registered once in bootstrap/app.php, so controllers just throw (or let Laravel throw)
 * and never build error responses themselves.
 *
 * By the time this runs, Laravel has already converted ModelNotFoundException to a 404
 * and AuthorizationException to a 403 HttpException, so mapping by status covers them.
 */
class ApiExceptionRenderer
{
    /** Fixed code and message for the HTTP statuses the API uses. */
    private const HTTP_ERRORS = [
        403 => ['forbidden', 'Forbidden.'],
        404 => ['not_found', 'Not found.'],
        405 => ['method_not_allowed', 'Method not allowed.'],
        429 => ['too_many_requests', 'Too many requests.'],
    ];

    /** Returning null hands the exception back to Laravel's default rendering. */
    public function __invoke(Throwable $e, Request $request): ?JsonResponse
    {
        if (! $request->is('api/*')) {
            return null;
        }

        if ($e instanceof ValidationException) {
            return $this->error(422, 'validation_error', 'The given data was invalid.', $e->errors());
        }

        if ($e instanceof AuthenticationException) {
            return $this->error(401, 'unauthenticated', 'Unauthenticated.');
        }

        // A resume so big that PHP dropped the whole request (over 10 MB). Answer as for any other
        // resume over 2 MB. No other route takes files, so elsewhere this stays a 413.
        if ($e instanceof PostTooLargeException && $request->isMethod('POST') && $request->is('api/v1/resumes')) {
            return $this->error(422, 'validation_error', 'The given data was invalid.', [
                'file' => [StoreResumeRequest::TOO_LARGE],
            ]);
        }

        if ($e instanceof HttpExceptionInterface) {
            $status = $e->getStatusCode();
            [$code, $message] = self::HTTP_ERRORS[$status] ?? ['http_error', $e->getMessage() ?: 'HTTP error.'];

            // Keep headers such as Retry-After on a 429.
            return $this->error($status, $code, $message)->withHeaders($e->getHeaders());
        }

        // Anything unexpected is a bug: never show its message (it may hold SQL or paths) unless debugging.
        return $this->error(500, 'server_error', config('app.debug') ? $e->getMessage() : 'Server error.');
    }

    /**
     * @param  array<string, list<string>>|null  $fields
     */
    private function error(int $status, string $code, string $message, ?array $fields = null): JsonResponse
    {
        $error = ['code' => $code, 'message' => $message];

        if ($fields !== null) {
            $error['fields'] = $fields;
        }

        return new JsonResponse(['error' => $error], $status);
    }
}
