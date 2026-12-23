<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Throwable;

/** /api/auth/* — replaces supabase.auth for staff, resellers and customers. */
class AuthController extends Controller
{
    private function err(string $msg, int $status = 400, string $code = 'invalid_credentials'): JsonResponse
    {
        return response()->json(['data' => null, 'error' => ['message' => $msg, 'status' => $status, 'code' => $code]], $status);
    }

    /**
     * Every auth endpoint goes through here so a server-side bug (bad config, a missing
     * column, a DB hiccup) always comes back as the {data,error} JSON envelope the
     * frontend understands, instead of Laravel's generic error body (which has no
     * "error" key and makes the UI show a bare "Request failed"). The real exception is
     * still logged in full so it can be found in storage/logs/laravel.log.
     */
    private function guard(string $action, \Closure $fn): JsonResponse
    {
        try {
            return $fn();
        } catch (Throwable $e) {
            Log::error("auth.$action failed", ['message' => $e->getMessage(), 'exception' => get_class($e), 'file' => $e->getFile() . ':' . $e->getLine()]);

            return $this->err('Something went wrong. Please try again.', 500, 'internal_error');
        }
    }

    public function login(Request $r): JsonResponse
    {
        return $this->guard('login', function () use ($r) {
            $email = mb_strtolower(trim((string) $r->input('email')));
            $key = 'login:' . $email . '|' . $r->ip();
            if (RateLimiter::tooManyAttempts($key, 10)) {
                return $this->err('Too many login attempts. Please wait a minute.', 429, 'over_request_rate_limit');
            }
            $u = $email !== '' ? AuthService::findByEmail($email) : null;
            $ok = $u && ! ($u->banned_until && $u->banned_until->isFuture()) && AuthService::check((string) $r->input('password'), $u->getAuthPassword());
            if (! $ok) {
                RateLimiter::hit($key, 60);
                return $this->err('Invalid login credentials');
            }
            RateLimiter::clear($key);
            return response()->json(['data' => ['session' => AuthService::issueSession($u), 'user' => AuthService::userArray($u)], 'error' => null]);
        });
    }

    private function current(Request $r, string $ability): ?User
    {
        $t = PersonalAccessToken::findToken((string) $r->bearerToken());
        if (! $t || ! $t->can($ability) || ($t->expires_at && $t->expires_at->isPast())) { return null; }
        $t->forceFill(['last_used_at' => now()])->save();
        return $t->tokenable;
    }

    public function user(Request $r): JsonResponse
    {
        return $this->guard('user', function () use ($r) {
            $u = $this->current($r, 'access');
            return $u ? response()->json(['data' => ['user' => AuthService::userArray($u)], 'error' => null]) : $this->err('Invalid or expired session', 401, 'bad_jwt');
        });
    }

    public function refresh(Request $r): JsonResponse
    {
        return $this->guard('refresh', function () use ($r) {
            $token = (string) ($r->input('refresh_token') ?: $r->bearerToken());
            $t = PersonalAccessToken::findToken($token);
            if (! $t || ! $t->can('refresh') || ($t->expires_at && $t->expires_at->isPast())) { return $this->err('Invalid Refresh Token', 401, 'refresh_token_not_found'); }
            $u = $t->tokenable;
            DB::table('personal_access_tokens')->where('tokenable_id', $u->id)->where('id', '<>', $t->id)->where('name', 'access')->where('created_at', '<', now()->subMinutes(5))->delete();
            $t->delete();
            return response()->json(['data' => ['session' => AuthService::issueSession($u), 'user' => AuthService::userArray($u)], 'error' => null]);
        });
    }

    public function logout(Request $r): JsonResponse
    {
        return $this->guard('logout', function () use ($r) {
            $u = $this->current($r, 'access');
            if ($u && $r->input('scope') !== 'local') {
                AuthService::revokeAll($u);
            } elseif ($t = PersonalAccessToken::findToken((string) $r->bearerToken())) {
                $t->delete();
            }
            return response()->json(['data' => null, 'error' => null]);
        });
    }

    /** supabase.auth.updateUser({password, data}) */
    public function update(Request $r): JsonResponse
    {
        return $this->guard('update', function () use ($r) {
            $u = $this->current($r, 'access');
            if (! $u) { return $this->err('Invalid or expired session', 401, 'bad_jwt'); }
            if ($r->filled('password')) {
                $pw = (string) $r->input('password');
                if (mb_strlen($pw) < 6) { return $this->err('Password should be at least 6 characters.', 422, 'weak_password'); }
                AuthService::setPassword($u, $pw);
            }
            if (is_array($r->input('data'))) {
                $u->user_metadata = array_merge($u->user_metadata ?? [], $r->input('data'));
                $u->save();
            }
            return response()->json(['data' => ['user' => AuthService::userArray($u->fresh())], 'error' => null]);
        });
    }

    /** supabase.auth.resetPasswordForEmail: always answers ok (no account enumeration). */
    public function recover(Request $r): JsonResponse
    {
        return $this->guard('recover', function () use ($r) {
            $email = mb_strtolower(trim((string) $r->input('email')));
            $key = 'recover:' . $r->ip();
            if (! RateLimiter::tooManyAttempts($key, 5) && $email !== '' && ($u = AuthService::findByEmail($email)) && ! str_ends_with($email, '@customer.local')) {
                RateLimiter::hit($key, 600);
                $token = Str::random(64);
                DB::table('password_reset_tokens')->updateOrInsert(['email' => $u->email], ['token' => hash('sha256', $token), 'created_at' => now()]);
                $redirect = (string) $r->input('redirect_to', '');
                $base = rtrim((string) config('app.url'), '/');
                $host = parse_url($redirect, PHP_URL_HOST);
                $allowed = $host && ($host === parse_url($base, PHP_URL_HOST) || in_array($host, (array) config('app.trusted_hosts', []), true));
                $link = ($allowed ? rtrim($redirect, '/') : $base . '/admin/reset-password') . (str_contains($redirect, '?') ? '&' : '?') . 'recovery_token=' . $token . '&email=' . urlencode($u->email);
                app(\App\Services\Mailer::class)->sendPasswordReset($u->email, $link);
            }
            return response()->json(['data' => [], 'error' => null]);
        });
    }

    /** Exchange a recovery link token for a session (frontend shim calls this when it sees ?recovery_token=). */
    public function verifyRecovery(Request $r): JsonResponse
    {
        return $this->guard('verifyRecovery', function () use ($r) {
            $row = DB::table('password_reset_tokens')->where('email', (string) $r->input('email'))->first();
            if (! $row || ! hash_equals($row->token, hash('sha256', (string) $r->input('token'))) || now()->parse($row->created_at)->addHour()->isPast()) {
                return $this->err('Email link is invalid or has expired', 401, 'otp_expired');
            }
            $u = AuthService::findByEmail($row->email);
            DB::table('password_reset_tokens')->where('email', $row->email)->delete();
            return response()->json(['data' => ['session' => AuthService::issueSession($u), 'user' => AuthService::userArray($u)], 'error' => null]);
        });
    }
}
