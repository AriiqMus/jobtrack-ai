<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configurePasswordRules();
        $this->configureRateLimits();
        $this->configurePasswordResetLink();
    }

    /**
     * Reset emails link to the React page, not to a Laravel route: this API has no web pages.
     * The page reads token and email from the query string and posts them to /auth/password-reset/confirm.
     */
    private function configurePasswordResetLink(): void
    {
        ResetPassword::createUrlUsing(fn (User $user, string $token) => config('app.frontend_url')
            .'/reset-password?token='.$token.'&email='.urlencode($user->email));
    }

    /** The one place password strength is defined; every Form Request uses Password::defaults(). */
    private function configurePasswordRules(): void
    {
        Password::defaults(function () {
            $rule = Password::min(8)->letters()->numbers();

            // Checks the Have I Been Pwned breach list (only a 5-character hash prefix is sent).
            // Production only: it makes a network call, which tests and offline development must not.
            return $this->app->isProduction() ? $rule->uncompromised() : $rule;
        });
    }

    /** Named limits, applied to routes with the throttle:<name> middleware (spec §12.2). */
    private function configureRateLimits(): void
    {
        // Register and password-reset requests: 5 per minute from one IP address.
        RateLimiter::for('auth', fn (Request $request) => Limit::perMinute(5)->by($request->ip()));

        // Login: 5 attempts per minute per account and IP. The email is normalised the same way
        // as at login, so "Ann@x.com" and "ann@x.com" share one counter.
        RateLimiter::for('login', fn (Request $request) => Limit::perMinute(5)->by(
            strtolower(trim($request->string('email')->toString())).'|'.$request->ip()
        ));

        // Resume uploads: 20 per hour per user, because reading a PDF is heavy work. The route
        // is behind auth:sanctum, which runs first, so there is always a user.
        RateLimiter::for('resume-uploads', fn (Request $request) => Limit::perHour(20)->by($request->user()?->id));
    }
}
