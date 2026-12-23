<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Applications\StoreApplicationRequest;
use App\Http\Requests\Applications\UpdateApplicationRequest;
use App\Http\Resources\ApplicationResource;
use App\Models\Application;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/**
 * The logged-in user's job applications (spec M2). Status changes have their own
 * endpoint (ApplicationStatusController), so history is always written.
 */
class ApplicationController extends Controller
{
    public function store(StoreApplicationRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $application = Application::createFor($user, $request->validated());

        return (new ApplicationResource($application->load('statusHistory')))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Application $application): ApplicationResource
    {
        Gate::authorize('view', $application); // someone else's: 404 (ADR 0009)

        return new ApplicationResource($application->load('statusHistory'));
    }

    /** Ownership was already checked by UpdateApplicationRequest::authorize(). */
    public function update(UpdateApplicationRequest $request, Application $application): ApplicationResource
    {
        $application->update($request->validated());

        return new ApplicationResource($application->load('statusHistory'));
    }

    public function destroy(Application $application): Response
    {
        Gate::authorize('delete', $application);

        $application->delete(); // history goes with it (cascade)

        return response()->noContent();
    }
}
