<?php

namespace App\Functions;

use App\Models\User;
use App\Services\AuthService;
use App\Services\SmsService;
use App\Services\SmsText;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** customer-auth edge function. Customers are users with email <digits>@customer.local. */
final class CustomerAuth
{
    private static function email(string $phone): string
    {
        return preg_replace('/\D/', '', $phone) . '@customer.local';
    }

    /** customers.auth_user_id does not exist in the live DB, so customers are matched by phone (digits, last 10). */
    private static function customerQuery(User $u)
    {
        $digits = preg_replace('/\D/', '', explode('@', (string) $u->email)[0]);
        $tail = substr($digits, -10);
        return DB::table('customers')->where('is_deleted', 0)->where('phone', 'like', '%' . $tail);
    }

    private static function validOtp(string $phone, string $otp, bool $verifyMsg = true): array
    {
        $r = DB::table('customer_otps')->where('phone', $phone)->where('verified', 0)->orderByDesc('created_at')->first();
        if (! $r) { return [null, FunctionContext::fail('No OTP found. Please request a new one.')]; }
        if (strtotime($r->expires_at . ' UTC') < time()) { return [null, FunctionContext::fail($verifyMsg ? 'OTP expired. Please request a new one.' : 'OTP expired.')]; }
        if ($r->attempts >= 5) { return [null, FunctionContext::fail($verifyMsg ? 'Too many attempts. Please request a new OTP.' : 'Too many attempts.')]; }
        DB::table('customer_otps')->where('id', $r->id)->update(['attempts' => $r->attempts + 1]);
        if (! hash_equals((string) $r->otp_code, $otp)) { return [null, FunctionContext::fail('Invalid OTP')]; }
        DB::table('customer_otps')->where('id', $r->id)->update(['verified' => 1]);
        return [$r, null];
    }

    private static function findOrCreate(string $phone, ?bool &$created = null): User
    {
        $email = self::email($phone);
        $u = AuthService::findByEmail($email);
        $created = false;
        if (! $u) {
            $u = new User(['email' => $email, 'password' => (string) Str::uuid(), 'user_metadata' => ['phone' => $phone, 'password_set' => false]]);
            $u->email_verified_at = now();
            $u->save();
            $created = true;
        }
        return $u;
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? null;
        $phone = (string) ($b['phone'] ?? '');
        switch ($action) {
            case 'send-otp':
                if (! preg_match('/^(?:\+?880|0)?1[3-9]\d{8}$/', $phone)) { return FunctionContext::fail('Invalid phone number'); }
                $recent = DB::table('customer_otps')->where('phone', $phone)->where('created_at', '>=', now()->utc()->subMinutes(10)->format('Y-m-d H:i:s.u'))->count();
                if ($recent >= 3) { return FunctionContext::fail('Too many OTP requests. Please wait 10 minutes.', 429); }
                // channel "whatsapp" (Zabely parity): the code goes to the customer's WhatsApp when the SMS did not arrive.
                $viaWhatsApp = ($b['channel'] ?? null) === 'whatsapp';
                if ($viaWhatsApp && ! \App\Services\WhatsApp\WhatsApp::otpReady()) { return FunctionContext::fail('WhatsApp code is not available right now. Please use SMS.'); }
                $otp = (string) random_int(100000, 999999);
                DB::table('customer_otps')->insert(['id' => (string) Str::uuid(), 'phone' => $phone, 'otp_code' => $otp, 'expires_at' => now()->utc()->addMinutes(5)->format('Y-m-d H:i:s.u')]);
                if ($viaWhatsApp) {
                    $text = \App\Services\WhatsApp\WhatsApp::render(\App\Services\WhatsApp\WhatsApp::OTP_TEXT, ['code' => $otp, 'site_name' => 'Aziz Bazar']);
                    $r = \App\Services\WhatsApp\WhatsApp::sendLogged('otp', $phone, $text, null, null, true);
                    if ($r === 'not_on_whatsapp') { return FunctionContext::fail('This number does not use WhatsApp. Please use SMS.'); }
                    return FunctionContext::ok(['success' => true, 'sent' => $r === 'sent', 'channel' => 'whatsapp']);
                }
                $sent = false;
                $cfg = SmsService::config();
                if ($cfg && ! empty($cfg['is_enabled'])) {
                    $sent = SmsService::dispatch($phone, SmsText::otp($otp, 5), (string) ($cfg['api_key'] ?? ''), (string) ($cfg['sender_id'] ?? ''))['success'];
                }
                // whatsapp_available only when a WhatsApp code is possible, so the page can offer "WhatsApp-এ কোড নিন".
                return FunctionContext::ok(['success' => true, 'sent' => $sent] + (\App\Services\WhatsApp\WhatsApp::otpReady() ? ['whatsapp_available' => true] : []));

            case 'verify-otp':
                if ($phone === '' || empty($b['otp'])) { return FunctionContext::fail('Phone and OTP required'); }
                [$rec, $err] = self::validOtp($phone, (string) $b['otp']);
                if ($err) { return $err; }
                $u = self::findOrCreate($phone, $created);
                $needs = $created || empty($u->user_metadata['password_set']);
                if ($created) {
                    DB::table('customers')->where('phone', $phone)->update(['updated_at' => DB::raw('updated_at')]); // no auth_user_id column in live schema
                }
                return FunctionContext::ok(['success' => true, 'session' => AuthService::issueSession($u), 'needs_password_setup' => $needs, 'user_id' => $u->id]);

            case 'set-password':
                if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
                $pw = (string) ($b['password'] ?? '');
                if (strlen($pw) < 6) { return FunctionContext::fail('Password must be at least 6 characters'); }
                AuthService::setPassword($c->user, $pw, ['password_set' => true]);
                return FunctionContext::ok(['success' => true]);

            case 'reset-password':
                $new = (string) ($b['new_password'] ?? '');
                if ($phone === '' || empty($b['otp']) || $new === '') { return FunctionContext::fail('Phone, OTP and new password required'); }
                if (strlen($new) < 6) { return FunctionContext::fail('Password must be at least 6 characters'); }
                [$rec, $err] = self::validOtp($phone, (string) $b['otp'], false);
                if ($err) { return $err; }
                $u = AuthService::findByEmail(self::email($phone));
                if (! $u) { return FunctionContext::fail('No account found for this phone number', 404); }
                AuthService::setPassword($u, $new, ['password_set' => true]);
                AuthService::revokeAll($u);
                return FunctionContext::ok(['success' => true]);

            case 'get-profile':
                if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
                $cu = self::customerQuery($c->user)->orderByDesc('created_at')->first(['id', 'name', 'phone', 'email', 'address', 'city', 'area']);
                return FunctionContext::ok(['success' => true, 'profile' => $cu ? (array) $cu : null]);

            case 'update-profile':
                if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
                $up = [];
                if (is_string($b['name'] ?? null) && mb_strlen(trim($b['name'])) >= 2) { $up['name'] = mb_substr(trim($b['name']), 0, 100); }
                foreach (['email' => 255, 'address' => 500, 'city' => 100, 'area' => 100] as $k => $n) {
                    if (is_string($b[$k] ?? null)) { $up[$k] = mb_substr(trim($b[$k]), 0, $n); }
                }
                if (! $up) { return FunctionContext::fail('No valid fields to update'); }
                $up['updated_at'] = now()->utc()->format('Y-m-d H:i:s.u');
                self::customerQuery($c->user)->update($up);
                return FunctionContext::ok(['success' => true]);

            case 'change-password':
                if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
                $cur = (string) ($b['current_password'] ?? ''); $new = (string) ($b['new_password'] ?? '');
                if ($cur === '' || $new === '') { return FunctionContext::fail('Current and new password required'); }
                if (strlen($new) < 6) { return FunctionContext::fail('New password must be at least 6 characters'); }
                if (! AuthService::check($cur, $c->user->getAuthPassword())) { return FunctionContext::fail('Current password is incorrect'); }
                AuthService::setPassword($c->user, $new, ['password_set' => true]);
                return FunctionContext::ok(['success' => true]);

            case 'verify-checkout-otp':
                if ($phone === '' || empty($b['otp'])) { return FunctionContext::fail('Phone and OTP required'); }
                [$rec, $err] = self::validOtp($phone, (string) $b['otp']);
                return $err ?? FunctionContext::ok(['success' => true]);

            case 'auto-register':
                if ($phone === '') { return FunctionContext::fail('Phone required'); }
                $u = self::findOrCreate($phone, $created);
                return FunctionContext::ok(['success' => true, 'user_id' => $u->id, 'existing' => ! $created]);
        }
        return FunctionContext::fail('Invalid action');
    }
}
