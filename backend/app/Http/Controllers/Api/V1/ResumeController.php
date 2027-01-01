<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Resumes\StoreResumeRequest;
use App\Http\Resources\ResumeResource;
use App\Models\User;
use App\Services\Resumes\ResumeUploader;
use Illuminate\Http\JsonResponse;

/** The logged-in user's resumes (spec M3). */
class ResumeController extends Controller
{
    public function store(StoreResumeRequest $request, ResumeUploader $uploader): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $resume = $uploader->upload($user, $request->file('file'), $request->validated('title'));

        return (new ResumeResource($resume))
            ->response()
            ->setStatusCode(201);
    }
}
