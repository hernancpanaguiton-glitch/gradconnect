<?php

namespace App\Providers;

use App\Listeners\RecordAuthActivity;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\ServiceProvider;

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
        Vite::prefetch(concurrency: 3);

        // Brand all markdown emails (notifications + verification) with the app theme.
        config(['mail.markdown.theme' => 'gradconnect']);

        // Laravel's default reset link carries ?email=, which leaks the address
        // into browser history, referrer headers and any proxy log the link
        // passes through. The token alone identifies the request; the user
        // re-enters their address on the form.
        ResetPassword::createUrlUsing(
            fn (object $notifiable, string $token): string => url(route('password.reset', ['token' => $token], false))
        );

        // Each sign-up can cost an AI call. A computer lab shares one address,
        // so leave room for a class, but not for a script running all day.
        RateLimiter::for('register', fn (Request $request) => [
            Limit::perMinute(30)->by('minute:'.$request->ip()),
            Limit::perDay(200)->by('day:'.$request->ip()),
        ]);

        // Audit trail (Fig. 15 "System Logs & Audit Trail"): RecordAuthActivity's
        // handleLogin/handleFailed/handleLogout are found by Laravel's event
        // discovery. Registering them here as well recorded every event twice.
    }
}
