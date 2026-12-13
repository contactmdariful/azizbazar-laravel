<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/** Resend e-mail helper (settings live in email_settings, same as before). */
final class Mailer
{
    public static function settings(): ?object
    {
        return DB::table('email_settings')->first();
    }

    private static function esc(mixed $s): string
    {
        return htmlspecialchars((string) ($s ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    public static function render(string $brand, string $heading, string $body, ?string $buttonText = null, ?string $buttonUrl = null): string
    {
        $paras = collect(preg_split('/\n{2,}/', self::esc($body)))->map(fn ($p) => '<p style="margin:0 0 14px;line-height:1.6;color:#333">' . str_replace("\n", '<br>', $p) . '</p>')->implode('');
        $btn = $buttonUrl ? '<p style="margin:24px 0"><a href="' . self::esc($buttonUrl) . '" style="background:#16a34a;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;display:inline-block">' . self::esc($buttonText ?: 'Open') . '</a></p>' : '';
        $b = self::esc($brand);
        return "<!doctype html><html><body style=\"margin:0;background:#ffffff;font-family:Arial,'Hind Siliguri',sans-serif\">\n<div style=\"max-width:560px;margin:0 auto;padding:28px 24px\">\n<h2 style=\"margin:0 0 6px;color:#16a34a\">$b</h2>\n<h3 style=\"margin:0 0 18px;color:#111\">" . self::esc($heading) . "</h3>\n{$paras}{$btn}\n<hr style=\"border:none;border-top:1px solid #eee;margin:24px 0\">\n<p style=\"font-size:12px;color:#888;margin:0\">$b</p>\n</div></body></html>";
    }

    /** @return array{sent: bool, error?: string, id?: string} */
    public static function send(string $to, string $subject, string $html, string $category, ?object $settings = null): array
    {
        $s = $settings ?? self::settings();
        if (! $s || ! $s->enabled || ! $s->resend_api_key || ! $s->from_email) {
            return ['sent' => false, 'error' => 'Email (Resend) is not configured or disabled'];
        }
        try {
            $res = Http::withToken($s->resend_api_key)->timeout(20)->post('https://api.resend.com/emails', array_filter([
                'from' => ($s->from_name ?: 'Store') . ' <' . $s->from_email . '>', 'to' => [$to], 'subject' => $subject, 'html' => $html, 'reply_to' => $s->reply_to ?: null,
            ]));
            if (! $res->successful()) {
                $msg = $res->json('message') ?: $res->body();
                $out = ['sent' => false, 'error' => 'Resend ' . $res->status() . ': ' . $msg];
            } else {
                $out = ['sent' => true, 'id' => $res->json('id')];
            }
        } catch (\Throwable $e) {
            $out = ['sent' => false, 'error' => $e->getMessage()];
        }
        DB::table('email_logs')->insert(['id' => (string) Str::uuid(), 'to_email' => $to, 'subject' => $subject, 'category' => $category, 'status' => $out['sent'] ? 'sent' : 'failed',
            'error' => $out['error'] ?? null, 'provider_id' => $out['id'] ?? null]);
        return $out;
    }

    public function sendPasswordReset(string $email, string $link): void
    {
        $s = self::settings();
        $brand = $s->from_name ?? 'Aziz Bazar';
        $html = self::render($brand, 'পাসওয়ার্ড রিসেট করুন', "আপনার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার অনুরোধ পাওয়া গেছে। নিচের বোতামে ক্লিক করে নতুন পাসওয়ার্ড সেট করুন।\n\nআপনি অনুরোধ না করে থাকলে এই ইমেইলটি উপেক্ষা করুন।", 'নতুন পাসওয়ার্ড সেট করুন', $link);
        if ($s && $s->enabled && $s->resend_api_key && $s->from_email && $s->send_password_reset) {
            self::send($email, "$brand - পাসওয়ার্ড রিসেট / Password reset", $html, 'password_reset', $s);
            return;
        }
        try { // fallback: the server's own mailer (SMTP / mail), as the old default mailer did
            Mail::html($html, fn ($m) => $m->to($email)->subject("$brand - Password reset"));
        } catch (\Throwable $e) {
            Log::warning('password reset mail failed: ' . $e->getMessage());
        }
    }
}
