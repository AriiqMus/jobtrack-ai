<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Resumes\StoreResumeRequest;
use App\Http\Resources\ResumeResource;
use App\Models\Resume;
use App\Models\User;
use App\Services\Resumes\ResumeUploader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** The logged-in user's resumes (spec M3). */
class ResumeController extends Controller
{
    /**
     * All of the caller's resumes, newest first, without their text. Built from the user's
     * own relation, so other users' rows are never in the query (ADR 0009).
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        /** @var User $user */
        $user = $request->user();

        return ResumeResource::collection(
            $user->resumes()
                ->select(Resume::LIST_COLUMNS)
                ->orderByDesc('created_at')
                ->orderByDesc('id') // breaks ties between uploads in the same second
                ->get()
        );
    }

    public function store(StoreResumeRequest $request, ResumeUploader $uploader): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $resume = $uploader->upload($user, $request->file('file'), $request->validated('title'));

        return (new ResumeResource($resume))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Resume $resume): ResumeResource
    {
        Gate::authorize('view', $resume); // someone else's: 404 (ADR 0009)

        return new ResumeResource($resume);
    }

    public function activate(Resume $resume): ResumeResource
    {
        Gate::authorize('activate', $resume);

        // The stored row, not $resume, which may be out of date. Deleted meanwhile: 404.
        return new ResumeResource($resume->activate());
    }

    public function destroy(Resume $resume): Response
    {
        Gate::authorize('delete', $resume);

        $resume->deleteWithFile();

        return response()->noContent();
    }
}
