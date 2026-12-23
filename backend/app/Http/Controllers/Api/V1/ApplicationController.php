<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Applications\ListApplicationsRequest;
use App\Http\Requests\Applications\StoreApplicationRequest;
use App\Http\Requests\Applications\UpdateApplicationRequest;
use App\Http\Resources\ApplicationResource;
use App\Models\Application;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/**
 * The logged-in user's job applications (spec M2). Status changes have their own
 * endpoint (ApplicationStatusController), so history is always written.
 */
class ApplicationController extends Controller
{
    /**
     * A page of the caller's applications. Built from the user's own relation, so
     * other users' rows are never in the query (ADR 0009). List items leave out the
     * long texts and the history.
     */
    public function index(ListApplicationsRequest $request): AnonymousResourceCollection
    {
        /** @var User $user */
        $user = $request->user();
        $filters = $request->validated();

        $applications = $user->applications()
            ->select(Application::LIST_COLUMNS)
            ->filter($filters)
            ->orderByParam($filters['ordering'] ?? null)
            ->paginate($filters['per_page'] ?? 20)
            ->withQueryString(); // keep the filters in the next/previous links

        return ApplicationResource::collection($applications);
    }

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
