<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ApplicationStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Applications\ChangeStatusRequest;
use App\Http\Resources\ApplicationResource;
use App\Models\Application;

/**
 * Move an application to another status (FR-05). This is the only way to change a
 * status, and Application::changeStatus() writes the history row (FR-06). Sending the
 * current status again is fine: nothing is written and the answer is still 200.
 */
class ApplicationStatusController extends Controller
{
    /** Ownership was already checked by ChangeStatusRequest::authorize(). */
    public function __invoke(ChangeStatusRequest $request, Application $application): ApplicationResource
    {
        // Validated as one of the enum values, so from() always succeeds.
        $application->changeStatus(ApplicationStatus::from($request->validated('status')));

        return new ApplicationResource($application->load('statusHistory'));
    }
}
