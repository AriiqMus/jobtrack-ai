<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\PersonalAccessToken;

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
     * Check the password ourselves instead of Auth::attempt(), which would also start a
     * cookie session that a token API doesn't use.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::where('email', $request->validated('email'))->first();

        if ($user === null || ! Hash::check($request->validated('password'), $user->password)) {
            // Same answer for "no such email" and "wrong password": don't reveal which accounts exist.
            return response()->json(['error' => [
                'code' => 'invalid_credentials',
                'message' => 'These credentials do not match our records.',
            ]], 401);
        }

        return response()->json($this->userWithToken($user, $request->string('device_name', 'web')->toString()));
    }

    /** Revoke only the token used for this request; the user's other devices stay logged in. */
    public function logout(Request $request): Response
    {
        /** @var User $user */
        $user = $request->user();

        /** @var PersonalAccessToken $token */
        $token = $user->currentAccessToken();
        $token->delete();

        return response()->noContent();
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
