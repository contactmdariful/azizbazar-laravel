<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\Mailer\Mailer as SymfonyMailer;
use Symfony\Component\Mailer\Transport;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;

/** Custom-SMTP e-mail helper (settings live in email_settings — a cPanel-provided SMTP account, or any mail host). */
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

    /** DSN scheme/port Symfony Mailer needs for a plain TLS (465) vs STARTTLS (587/25) connection. */
    private static function transport(object $s): SymfonyMailer
    {
        $enc = strtolower((string) ($s->smtp_encryption ?: 'tls'));
        $scheme = $enc === 'ssl' ? 'smtps' : 'smtp';
        $port = (int) ($s->smtp_port ?: ($scheme === 'smtps' ? 465 : 587));
        $dsn = sprintf(
            '%s://%s:%s@%s:%d',
            $scheme,
            rawurlencode((string) ($s->smtp_username ?? '')),
            rawurlencode((string) ($s->smtp_password ?? '')),
            rawurlencode((string) $s->smtp_host),
            $port,
        );
        if ($enc === 'none') { $dsn .= '?verify_peer=0'; }
        return new SymfonyMailer(Transport::fromDsn($dsn));
    }

    /** @return array{sent: bool, error?: string, id?: string} */
    public static function send(string $to, string $subject, string $html, string $category, ?object $settings = null): array
    {
        $s = $settings ?? self::settings();
        if (! $s || ! $s->enabled || ! $s->smtp_host || ! $s->from_email) {
            return ['sent' => false, 'error' => 'Email (SMTP) is not configured or disabled'];
        }
        try {
            $email = (new Email())
                ->from(new Address($s->from_email, $s->from_name ?: 'Store'))
                ->to($to)->subject($subject)->html($html);
            if (! empty($s->reply_to)) { $email->replyTo($s->reply_to); }
            self::transport($s)->send($email);
            $out = ['sent' => true, 'id' => (string) Str::uuid()];
        } catch (\Throwable $e) {
            $out = ['sent' => false, 'error' => $e->getMessage()];
        }
        DB::table('email_logs')->insert(['id' => (string) Str::uuid(), 'to_email' => $to, 'subject' => $subject, 'category' => $category, 'status' => $out['sent'] ? 'sent' : 'failed',
            'error' => $out['error'] ?? null, 'provider_id' => $out['id'] ?? null]);
        return $out;
    }

    /** 6-digit password reset code for the AB Reseller app. */
    public function sendAppResetCode(string $email, string $code): void
    {
        $s = self::settings();
        $brand = $s->from_name ?? 'Aziz Bazar';
        if (! $s || ! $s->enabled || ! $s->smtp_host || ! $s->from_email || ! $s->send_password_reset) {
            Log::warning('app reset code not sent: SMTP is not configured or password-reset emails are disabled');
            return;
        }
        $html = self::render($brand, 'পাসওয়ার্ড রিসেট কোড', "AB Reseller অ্যাপে এই কোডটি দিন: {$code}\n\nকোডটি ১৫ মিনিট পর্যন্ত কাজ করবে। আপনি অনুরোধ না করে থাকলে এই ইমেইলটি উপেক্ষা করুন।", null, null);
        self::send($email, "$brand - AB Reseller পাসওয়ার্ড কোড", $html, 'password_reset', $s);
    }

    public function sendPasswordReset(string $email, string $link): void
    {
        $s = self::settings();
        $brand = $s->from_name ?? 'Aziz Bazar';
        $html = self::render($brand, 'পাসওয়ার্ড রিসেট করুন', "আপনার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার অনুরোধ পাওয়া গেছে। নিচের বোতামে ক্লিক করে নতুন পাসওয়ার্ড সেট করুন।\n\nআপনি অনুরোধ না করে থাকলে এই ইমেইলটি উপেক্ষা করুন।", 'নতুন পাসওয়ার্ড সেট করুন', $link);
        if ($s && $s->enabled && $s->smtp_host && $s->from_email && $s->send_password_reset) {
            self::send($email, "$brand - পাসওয়ার্ড রিসেট / Password reset", $html, 'password_reset', $s);
            return;
        }
        Log::warning('password reset mail not sent: SMTP is not configured or password-reset emails are disabled');
    }
}
