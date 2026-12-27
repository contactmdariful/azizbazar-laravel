<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AuthService;
use App\Services\Mailer;
use App\Services\ResellerApp\Devices;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\PersonalAccessToken;
use Throwable;

/** /api/app/* — sign-in for the AB Reseller mobile app. Only existing, approved resellers; no sign-up. */
class ResellerAppController extends Controller
{
    private function ok(array $data = []): JsonResponse
    {
        return response()->json(['data' => (object) $data, 'error' => null]);
    }

    private function err(string $msg, int $status, string $code, array $extra = []): JsonResponse
    {
        return response()->json(['data' => null, 'error' => ['message' => $msg, 'status' => $status, 'code' => $code] + $extra], $status);
    }

    private function guard(string $action, \Closure $fn): JsonResponse
    {
        try {
            return $fn();
        } catch (Throwable $e) {
            Log::error("app.$action failed", ['message' => $e->getMessage(), 'file' => $e->getFile() . ':' . $e->getLine()]);
            return $this->err('সার্ভারে সমস্যা হয়েছে, একটু পরে আবার চেষ্টা করুন।', 500, 'internal_error');
        }
    }

    /** The reseller behind this user, or an error response explaining why the app is closed to them. */
    private function reseller(User $u): object
    {
        if (Devices::banned($u)) { return $this->err('এই অ্যাকাউন্ট বন্ধ আছে।', 403, 'not_allowed'); }
        $r = DB::table('resellers')->where('user_id', $u->id)->first();
        if (! $r) { return $this->err('এই অ্যাপ শুধু অনুমোদিত রিসেলারদের জন্য।', 403, 'not_reseller'); }
        if ($r->status !== 'approved') {
            $m = ['pending' => 'আপনার আবেদন এখনো যাচাই হচ্ছে।', 'rejected' => 'আপনার রিসেলার আবেদন অনুমোদিত হয়নি।', 'suspended' => 'আপনার রিসেলার অ্যাকাউন্ট সাময়িক বন্ধ আছে। সাপোর্টে যোগাযোগ করুন।'];
            return $this->err($m[$r->status] ?? 'অ্যাকাউন্ট সক্রিয় নয়।', 403, 'not_approved');
        }
        return $r;
    }

    private function brief(object $r): array
    {
        return ['id' => $r->id, 'full_name' => $r->full_name, 'business_name' => $r->business_name, 'email' => $r->email, 'phone' => $r->phone];
    }

    public function login(Request $r): JsonResponse
    {
        return $this->guard('login', function () use ($r) {
            $email = mb_strtolower(trim((string) $r->input('email')));
            // Same bucket as the web sign-in, so the app gives no extra password guesses.
            $key = 'login:' . $email . '|' . $r->ip();
            if (RateLimiter::tooManyAttempts($key, 10)) { return $this->err('অনেকবার চেষ্টা হয়েছে। এক মিনিট পরে আবার চেষ্টা করুন।', 429, 'too_many'); }
            $u = $email !== '' ? AuthService::findByEmail($email) : null;
            if (! $u || ! AuthService::check((string) $r->input('password'), $u->getAuthPassword())) {
                RateLimiter::hit($key, 60);
                return $this->err('ইমেইল বা পাসওয়ার্ড ভুল।', 400, 'invalid_credentials');
            }
            $res = $this->reseller($u);
            if ($res instanceof JsonResponse) { return $res; }
            RateLimiter::clear($key);
            [$d, $deviceKey] = Devices::register($u, $res, $r->only('device_name', 'platform', 'app_version'), $r->string('device_key')->toString() ?: null, $r->ip());
            return $this->ok(['device_key' => $deviceKey, 'device_id' => $d->id, 'session' => Devices::session($u, $d->id), 'reseller' => $this->brief($res)]);
        });
    }

    /** PIN (or fingerprint, which releases the stored PIN on the phone) → a new session. */
    public function unlock(Request $r): JsonResponse
    {
        return $this->guard('unlock', fn () => DB::transaction(function () use ($r) {
            $d = Devices::find((string) $r->input('device_key'), lock: true);
            if (! $d || $d->revoked_at) { return $this->err('এই ফোন থেকে লগ আউট হয়ে গেছে। পাসওয়ার্ড দিয়ে আবার লগইন করুন।', 401, 'device_revoked'); }
            $u = User::find($d->user_id);
            if (! $u || $d->password_mark !== Devices::passwordMark($u)) {
                Devices::revoke($d->id, 'password_changed');
                return $this->err('পাসওয়ার্ড বদলেছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।', 401, 'device_revoked');
            }
            $res = $this->reseller($u);
            if ($res instanceof JsonResponse) { return $res; }
            if ($d->pin_hash === null) { return $this->err('PIN রিসেট করা হয়েছে। পাসওয়ার্ড দিয়ে লগইন করে নতুন PIN দিন।', 401, 'pin_reset'); }
            if (! Hash::check((string) $r->input('pin'), $d->pin_hash)) {
                $n = $d->pin_attempts + 1;
                if ($n >= Devices::MAX_PIN_ATTEMPTS) {
                    Devices::revoke($d->id, 'wrong_pin');
                    return $this->err('PIN অনেকবার ভুল হয়েছে। পাসওয়ার্ড দিয়ে আবার লগইন করুন।', 401, 'device_revoked');
                }
                DB::table('reseller_app_devices')->where('id', $d->id)->update(['pin_attempts' => $n, 'updated_at' => now()]);
                $left = Devices::MAX_PIN_ATTEMPTS - $n;
                return $this->err("PIN ভুল। আর {$left} বার চেষ্টা করা যাবে।", 400, 'wrong_pin', ['attempts_left' => $left]);
            }
            DB::table('reseller_app_devices')->where('id', $d->id)->update(['pin_attempts' => 0, 'last_used_at' => now(), 'last_ip' => $r->ip(),
                'app_version' => mb_substr((string) $r->input('app_version', $d->app_version), 0, 20) ?: null, 'updated_at' => now()]);
            return $this->ok(['session' => Devices::session($u, $d->id), 'reseller' => $this->brief($res)]);
        }));
    }

    /** [user, device] behind a session made by this app. */
    private function current(Request $r): ?array
    {
        $t = PersonalAccessToken::findToken((string) $r->bearerToken());
        if (! $t || ! $t->can('access') || ($t->expires_at && $t->expires_at->isPast()) || ! str_starts_with($t->name, 'app:')) { return null; }
        $d = DB::table('reseller_app_devices')->where('id', substr($t->name, 4))->whereNull('revoked_at')->first();
        return $d && $t->tokenable ? [$t->tokenable, $d] : null;
    }

    private function noSession(): JsonResponse
    {
        return $this->err('সেশন শেষ হয়েছে। PIN দিয়ে আবার ঢুকুন।', 401, 'no_session');
    }

    /** First PIN after sign-in, or change it (then the current PIN is required). */
    public function pin(Request $r): JsonResponse
    {
        return $this->guard('pin', function () use ($r) {
            if (! $c = $this->current($r)) { return $this->noSession(); }
            [, $d] = $c;
            $pin = (string) $r->input('pin');
            if (! preg_match('/^\d{4}$/', $pin)) { return $this->err('PIN ৪ সংখ্যার হতে হবে।', 422, 'bad_pin'); }
            if (Devices::weakPin($pin)) { return $this->err('এত সহজ PIN দেওয়া যাবে না (যেমন 1111, 1234)।', 422, 'weak_pin'); }
            if ($d->pin_hash !== null && ! Hash::check((string) $r->input('current_pin'), $d->pin_hash)) {
                $n = $d->pin_attempts + 1;
                if ($n >= Devices::MAX_PIN_ATTEMPTS) { Devices::revoke($d->id, 'wrong_pin'); return $this->err('PIN অনেকবার ভুল হয়েছে। আবার লগইন করুন।', 401, 'device_revoked'); }
                DB::table('reseller_app_devices')->where('id', $d->id)->update(['pin_attempts' => $n]);
                return $this->err('বর্তমান PIN ভুল।', 400, 'wrong_pin');
            }
            Devices::setPin($d->id, $pin);
            return $this->ok(['pin_set' => true]);
        });
    }

    /** Change the password from inside the app; this phone stays signed in, others are signed out. */
    public function changePassword(Request $r): JsonResponse
    {
        return $this->guard('changePassword', function () use ($r) {
            if (! $c = $this->current($r)) { return $this->noSession(); }
            [$u, $d] = $c;
            $key = 'apppw:' . $u->id;
            if (RateLimiter::tooManyAttempts($key, 5)) { return $this->err('একটু পরে আবার চেষ্টা করুন।', 429, 'too_many'); }
            if (! AuthService::check((string) $r->input('current_password'), $u->getAuthPassword())) {
                RateLimiter::hit($key, 600);
                return $this->err('বর্তমান পাসওয়ার্ড ভুল।', 400, 'invalid_credentials');
            }
            $pw = (string) $r->input('password');
            if (mb_strlen($pw) < 6) { return $this->err('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 422, 'weak_password'); }
            AuthService::setPassword($u, $pw);
            DB::table('reseller_app_devices')->where('id', $d->id)->update(['password_mark' => Devices::passwordMark($u->fresh()), 'updated_at' => now()]);
            // Every other sign-in (web and other phones) ends with the old password.
            DB::table('personal_access_tokens')->where('tokenable_id', $u->id)->where('name', '<>', 'app:' . $d->id)->delete();
            foreach (DB::table('reseller_app_devices')->where('user_id', $u->id)->where('id', '<>', $d->id)->whereNull('revoked_at')->pluck('id') as $id) { Devices::revoke($id, 'password_changed'); }
            return $this->ok(['changed' => true]);
        });
    }

    public function logout(Request $r): JsonResponse
    {
        return $this->guard('logout', function () use ($r) {
            if ($d = Devices::find((string) $r->input('device_key'))) { Devices::revoke($d->id, 'logout'); }
            return $this->ok(['logged_out' => true]);
        });
    }

    /** Email a 6-digit code. Always answers ok, so nobody can probe which emails exist. */
    public function passwordCode(Request $r): JsonResponse
    {
        return $this->guard('passwordCode', function () use ($r) {
            $email = mb_strtolower(trim((string) $r->input('email')));
            $ipKey = 'appcode:' . $r->ip();
            $mailKey = 'appcode-mail:' . $email;
            if (RateLimiter::tooManyAttempts($ipKey, 5) || RateLimiter::tooManyAttempts($mailKey, 3)) { return $this->err('অনেকবার কোড চাওয়া হয়েছে। ১০ মিনিট পরে আবার চেষ্টা করুন।', 429, 'too_many'); }
            RateLimiter::hit($ipKey, 600);
            RateLimiter::hit($mailKey, 600);
            $u = $email !== '' ? AuthService::findByEmail($email) : null;
            if ($u && DB::table('resellers')->where('user_id', $u->id)->exists()) {
                $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                DB::table('reseller_app_reset_codes')->updateOrInsert(['email' => $email], ['code_hash' => hash('sha256', $code), 'attempts' => 0, 'created_at' => now()]);
                app(Mailer::class)->sendAppResetCode($u->email, $code);
            }
            return $this->ok(['sent' => true]);
        });
    }

    public function passwordReset(Request $r): JsonResponse
    {
        return $this->guard('passwordReset', function () use ($r) {
            $email = mb_strtolower(trim((string) $r->input('email')));
            $pw = (string) $r->input('password');
            if (mb_strlen($pw) < 6) { return $this->err('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 422, 'weak_password'); }
            $bad = fn () => $this->err('কোড ভুল অথবা মেয়াদ শেষ।', 400, 'bad_code');
            $row = DB::table('reseller_app_reset_codes')->where('email', $email)->first();
            if (! $row || now()->parse($row->created_at)->addMinutes(15)->isPast() || $row->attempts >= 5) { return $bad(); }
            if (! hash_equals($row->code_hash, hash('sha256', (string) $r->input('code')))) {
                DB::table('reseller_app_reset_codes')->where('email', $email)->increment('attempts');
                return $bad();
            }
            $u = AuthService::findByEmail($email);
            if (! $u) { return $bad(); }
            DB::table('reseller_app_reset_codes')->where('email', $email)->delete();
            AuthService::setPassword($u, $pw);
            AuthService::revokeAll($u);
            Devices::revokeForUser($u->id, 'password_changed');
            return $this->ok(['reset' => true]);
        });
    }
}
