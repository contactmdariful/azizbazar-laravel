<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/**
 * Keeps a real /favicon.ico file in the web root equal to the favicon saved in Settings → Branding.
 * Browsers request /favicon.ico on every page (also API/JSON pages without <link rel="icon">); a real file
 * works on every server setup, independent of rewrite rules. Written at deploy time (artisan favicon:publish)
 * and again whenever the branding settings are saved.
 */
final class Favicon
{
    /** Where deploy told us the web root is (shared storage, survives deploys). */
    public const ROOT_FILE = 'web_root.txt';

    public static function savedUrl(): string
    {
        $raw = DB::table('site_settings')->where('key', 'site_info')->value('value');
        $info = is_string($raw) ? (json_decode($raw, true) ?: []) : (array) $raw;
        return trim((string) ($info['favicon_url'] ?? ''));
    }

    /** Bytes of the saved favicon, or null when none is saved / it cannot be read. */
    public static function bytes(): ?string
    {
        $url = self::savedUrl();
        if ($url === '') { return null; }
        if (preg_match('#/storage/(?:v1/object/public/)?([^?]+)$#', parse_url($url, PHP_URL_PATH) ?: '', $m)) {
            $path = rawurldecode($m[1]);
            $disk = Storage::disk('public');
            if (! str_contains($path, '..') && $disk->exists($path)) { return $disk->get($path); }
        }
        if (preg_match('#^https?://#i', $url)) {
            try {
                $res = Http::timeout(15)->get($url);
                if ($res->ok() && str_starts_with(strtolower((string) $res->header('Content-Type')), 'image/')) { return $res->body(); }
            } catch (\Throwable) {
                return null;
            }
        }
        return null;
    }

    public static function webRoot(): ?string
    {
        $f = storage_path('app/' . self::ROOT_FILE);
        $root = is_file($f) ? trim((string) file_get_contents($f)) : '';
        return $root !== '' && is_dir($root) ? $root : null;
    }

    /** Write <web root>/favicon.ico. Falls back to the shipped favicon.png. Returns what was written. */
    public static function publish(?string $root = null): string
    {
        if ($root !== null) { @file_put_contents(storage_path('app/' . self::ROOT_FILE), $root); }
        $root ??= self::webRoot();
        if (! $root) { return 'no web root known'; }
        $bytes = self::bytes();
        $source = 'saved favicon';
        if ($bytes === null && is_file($root . '/favicon.png')) { $bytes = file_get_contents($root . '/favicon.png'); $source = 'default favicon.png'; }
        if ($bytes === null) { return 'nothing to write'; }
        $tmp = $root . '/favicon.ico.tmp';
        file_put_contents($tmp, $bytes);
        rename($tmp, $root . '/favicon.ico');
        return $source . ' (' . strlen($bytes) . ' bytes)';
    }
}
