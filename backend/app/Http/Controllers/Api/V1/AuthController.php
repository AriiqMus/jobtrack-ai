<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Http\JsonResponse;

/**
 * Account creation and token-based login/logout (spec M1, FR-01, FR-02).
 */
class AuthController extends Controller
{
    /** Create the account and log it in, so the frontend needs no second request. */
    public function register(RegisterRequest $request): JsonResponse
    {
        $user = User::create($request->safe()->only(['full_name', 'email', 'password']));

        return response()->json($this->userWithToken($user, $request->string('device_name', 'web')->toString()), 201);
    }

    /**
     * One token per device: logging in on a phone doesn't log the laptop out.
     *
     * @return array{user: UserResource, token: string}
     */
    private function userWithToken(User $user, string $deviceName): array
    {
        return [
            'user' => new UserResource($user),
            'token' => $user->createToken($deviceName)->plainTextToken,
        ];
    }
}
