<?php

use App\Http\Controllers\Api\V1\HealthController;
use Illuminate\Support\Facades\Route;

// Every endpoint is versioned under /api/v1 (the "api" prefix is added in bootstrap/app.php).
Route::prefix('v1')->group(function () {
    Route::get('/health', HealthController::class);
});
