<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Me\UpdatePasswordRequest;
use App\Http\Requests\Me\UpdateProfileRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * The logged-in user's own account: profile, reminder settings and password (spec M1).
 */
class MeController extends Controller
{
    public function show(Request $request): UserResource
    {
        return new UserResource($this->user($request));
    }

    public function update(UpdateProfileRequest $request): UserResource
    {
        $user = $this->user($request);
        $user->update($request->safe()->except('current_password'));

        return new UserResource($user);
    }

    /** Change the password and log out every other device; this one stays logged in. */
    public function updatePassword(UpdatePasswordRequest $request): Response
    {
        $user = $this->user($request);
        $user->update(['password' => $request->validated('password')]);

        /** @var PersonalAccessToken $current */
        $current = $user->currentAccessToken();
        $user->tokens()->whereKeyNot($current->getKey())->delete();

        return response()->noContent();
    }

    /** Routes using this controller sit behind auth:sanctum, so there is always a user. */
    private function user(Request $request): User
    {
        /** @var User */
        return $request->user();
    }
}
