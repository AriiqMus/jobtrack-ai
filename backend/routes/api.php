<?php

use App\Http\Controllers\Api\V1\ApplicationController;
use App\Http\Controllers\Api\V1\ApplicationStatusController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\MeController;
use App\Http\Controllers\Api\V1\PasswordResetController;
use App\Http\Controllers\Api\V1\ResumeController;
use App\Http\Controllers\Api\V1\ResumeFileController;
use Illuminate\Support\Facades\Route;

// Every endpoint is versioned under /api/v1 (the "api" prefix is added in bootstrap/app.php).
Route::prefix('v1')->group(function () {
    Route::get('/health', HealthController::class);

    // Public auth endpoints, rate limited (limits are defined in AppServiceProvider).
    Route::prefix('auth')->name('auth.')->group(function () {
        Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth')->name('register');
        Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login')->name('login');
        Route::post('/password-reset', [PasswordResetController::class, 'request'])->middleware('throttle:auth')->name('password-reset');
        Route::post('/password-reset/confirm', [PasswordResetController::class, 'confirm'])->middleware('throttle:auth')->name('password-reset.confirm');
    });

    // Everything below needs a valid, unexpired Bearer token.
    Route::middleware('auth:sanctum')->group(function () {
        Route::post('/auth/logout', [AuthController::class, 'logout'])->name('auth.logout');

        Route::get('/me', [MeController::class, 'show'])->name('me.show');
        Route::patch('/me', [MeController::class, 'update'])->name('me.update');
        Route::put('/me/password', [MeController::class, 'updatePassword'])->name('me.password');

        // {application} must be a UUID: anything else is a 404 here, before Postgres sees it.
        Route::apiResource('applications', ApplicationController::class)
            ->whereUuid('application');
        // The only way to change a status, so every change is recorded in status_history.
        Route::post('/applications/{application}/status', ApplicationStatusController::class)
            ->whereUuid('application')
            ->name('applications.status');

        Route::post('/resumes', [ResumeController::class, 'store'])
            ->middleware('throttle:resume-uploads')
            ->name('resumes.store');
        Route::apiResource('resumes', ResumeController::class)
            ->only(['index', 'show', 'destroy'])
            ->whereUuid('resume');
        Route::post('/resumes/{resume}/activate', [ResumeController::class, 'activate'])
            ->whereUuid('resume')
            ->name('resumes.activate');
        Route::get('/resumes/{resume}/file', ResumeFileController::class)
            ->whereUuid('resume')
            ->name('resumes.file');
    });
});
