<?php

namespace App\Functions;

use App\Services\AuthService;
use App\Services\Mailer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

final class EmailService
{
    private const EMAIL = '/^[^\s@]+@[^\s@]+\.[^\s@]+$/';

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = (string) ($b['action'] ?? '');
        if ($action === 'password_reset') {
            $email = mb_strtolower(trim((string) ($b['email'] ?? '')));
            if (! preg_match(self::EMAIL, $email) || strlen($email) > 255) { return FunctionContext::fail('Valid email required'); }
            $origin = (string) $c->request->header('Origin', '');
            $redirect = (string) ($b['redirect_to'] ?? '');
            if ($redirect && $origin && ! str_starts_with($redirect, $origin)) { return FunctionContext::fail('Invalid redirect'); }
            $req = $c->request->duplicate(['email' => $email, 'redirect_to' => $redirect]);
            app(\App\Http\Controllers\AuthController::class)->recover($req);
            return FunctionContext::ok(['ok' => true]);
        }
        if (! $c->user && ! $c->system) { return FunctionContext::fail('Unauthorized', 401); }
        $a = $c->access();
        if (! $c->isStaff()) { return FunctionContext::fail('Forbidden', 403); }
        $isAdmin = $c->system || DB::table('user_roles')->where('user_id', $c->user->id)->whereIn('role', ['super_admin', 'admin'])->exists();
        $s = Mailer::settings();
        $brand = $s->from_name ?? 'Aziz Bazar';

        if ($action === 'get_settings') {
            if (! $s) { return FunctionContext::ok(['settings' => null]); }
            $pw = (string) ($s->smtp_password ?? '');
            $arr = (array) $s;
            unset($arr['smtp_password']);
            $arr['has_password'] = $pw !== '';
            return FunctionContext::ok(['settings' => $arr]);
        }
        if ($action === 'save_settings') {
            if (! $isAdmin) { return FunctionContext::fail('Only admins can change email settings', 403); }
            $p = (array) ($b['settings'] ?? []);
            $from = trim((string) ($p['from_email'] ?? '')); $reply = trim((string) ($p['reply_to'] ?? ''));
            if ($from !== '' && ! preg_match(self::EMAIL, $from)) { return FunctionContext::fail('Invalid sender email'); }
            if ($reply !== '' && ! preg_match(self::EMAIL, $reply)) { return FunctionContext::fail('Invalid reply-to email'); }
            $host = trim((string) ($p['smtp_host'] ?? ''));
            if ($host !== '' && (strlen($host) > 255 || preg_match('#^https?://#i', $host))) { return FunctionContext::fail('Invalid SMTP host'); }
            $port = $p['smtp_port'] ?? null;
            if ($port !== null && $port !== '' && (! is_numeric($port) || (int) $port < 1 || (int) $port > 65535)) { return FunctionContext::fail('Invalid SMTP port'); }
            $enc = strtolower(trim((string) ($p['smtp_encryption'] ?? 'tls')));
            if (! in_array($enc, ['tls', 'ssl', 'none'], true)) { return FunctionContext::fail('Invalid encryption type'); }
            $u = ['provider' => 'smtp', 'enabled' => ! empty($p['enabled']) ? 1 : 0, 'from_name' => mb_substr(trim((string) ($p['from_name'] ?? '')), 0, 100) ?: 'Aziz Bazar', 'from_email' => $from ?: null, 'reply_to' => $reply ?: null,
                'smtp_host' => $host ?: null, 'smtp_port' => ($port !== null && $port !== '') ? (int) $port : null, 'smtp_encryption' => $enc,
                'smtp_username' => trim((string) ($p['smtp_username'] ?? '')) ?: null,
                'send_password_reset' => ! empty($p['send_password_reset']) ? 1 : 0, 'send_order_updates' => ! empty($p['send_order_updates']) ? 1 : 0, 'send_reseller_notices' => ! empty($p['send_reseller_notices']) ? 1 : 0];
            if (is_string($p['smtp_password'] ?? null) && trim($p['smtp_password']) !== '') {
                $u['smtp_password'] = trim($p['smtp_password']);
            }
            if (! empty($p['clear_password'])) { $u['smtp_password'] = null; }
            $u['updated_at'] = now()->utc()->format('Y-m-d H:i:s.u');
            if ($s) { DB::table('email_settings')->where('id', $s->id)->update($u); } else { DB::table('email_settings')->insert($u + ['id' => (string) Str::uuid()]); }
            return FunctionContext::ok(['ok' => true]);
        }
        if (in_array($action, ['send_test', 'send_message'], true)) {
            $to = trim((string) ($b['to'] ?? ''));
            if (! preg_match(self::EMAIL, $to)) { return FunctionContext::fail('Valid recipient email required'); }
            if ($action === 'send_test') {
                $subject = "$brand - Test email";
                $text = "অভিনন্দন! আপনার SMTP ইমেইল সেটআপ সঠিকভাবে কাজ করছে।\n\nYour SMTP email setup is working.";
            } else {
                $subject = mb_substr(trim((string) ($b['subject'] ?? '')), 0, 200);
                $text = mb_substr(trim((string) ($b['message'] ?? '')), 0, 10000);
                if ($subject === '' || $text === '') { return FunctionContext::fail('Subject and message required'); }
            }
            $r = Mailer::send($to, $subject, Mailer::render($brand, $subject, $text), $action === 'send_test' ? 'test' : 'admin_message', $s);
            return $r['sent'] ? FunctionContext::ok(['ok' => true]) : FunctionContext::fail((string) $r['error']);
        }
        if ($action === 'reseller_status') {
            $r = DB::table('resellers')->where('id', (string) ($b['reseller_id'] ?? ''))->first();
            if (! $r || ! $r->email) { return FunctionContext::ok(['ok' => true, 'skipped' => 'no email']); }
            if (! $s || ! $s->send_reseller_notices) { return FunctionContext::ok(['ok' => true, 'skipped' => 'disabled']); }
            $msgs = [
                'approved' => ['আপনার রিসেলার আবেদন অনুমোদিত হয়েছে 🎉', "প্রিয় {$r->full_name}, আপনার রিসেলার অ্যাকাউন্ট এখন সক্রিয়। লগইন করে রিসেলার ড্যাশবোর্ড থেকে প্রোডাক্ট ও রিসেলার প্রাইস দেখতে পারবেন।"],
                'rejected' => ['রিসেলার আবেদন সম্পর্কে', "প্রিয় {$r->full_name}, দুঃখিত, এই মুহূর্তে আপনার আবেদনটি অনুমোদন করা সম্ভব হয়নি।" . ($r->admin_note ? "\n\nকারণ: {$r->admin_note}" : '')],
                'suspended' => ['রিসেলার অ্যাকাউন্ট স্থগিত', "প্রিয় {$r->full_name}, আপনার রিসেলার অ্যাকাউন্ট সাময়িকভাবে স্থগিত করা হয়েছে। বিস্তারিত জানতে আমাদের সাথে যোগাযোগ করুন।"],
            ];
            $m = $msgs[$r->status] ?? null;
            if (! $m) { return FunctionContext::ok(['ok' => true, 'skipped' => 'status']); }
            $origin = (string) $c->request->header('Origin', '');
            $res = Mailer::send($r->email, "$brand - {$m[0]}", Mailer::render($brand, $m[0], $m[1], $r->status === 'approved' && $origin ? 'ড্যাশবোর্ডে যান' : null, $r->status === 'approved' && $origin ? "$origin/reseller" : null), 'reseller_notice', $s);
            return FunctionContext::ok(['ok' => true, 'sent' => $res['sent'], 'error' => $res['error'] ?? null]);
        }
        return FunctionContext::fail('Unknown action');
    }
}
