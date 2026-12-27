<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * /favicon.ico — the favicon saved in Settings → Branding (site_settings.site_info.favicon_url).
 * Browsers ask for /favicon.ico on every page, including API/JSON pages that have no <link rel="icon">;
 * without this they kept showing an old cached icon from the previous host.
 */
class FaviconController extends Controller
{
    public function __invoke()
    {
        $raw = DB::table('site_settings')->where('key', 'site_info')->value('value');
        $info = is_string($raw) ? (json_decode($raw, true) ?: []) : (array) $raw;
        $url = trim((string) ($info['favicon_url'] ?? ''));
        $headers = ['Cache-Control' => 'public, max-age=3600'];

        // A file stored on this server: send the bytes directly (works for every browser and crawler).
        if ($url !== '' && preg_match('#/storage/(?:v1/object/public/)?([^?]+)$#', parse_url($url, PHP_URL_PATH) ?: '', $m)) {
            $path = rawurldecode($m[1]);
            $disk = Storage::disk('public');
            if (! str_contains($path, '..') && $disk->exists($path)) {
                return response($disk->get($path), 200, $headers + ['Content-Type' => $disk->mimeType($path) ?: 'image/png']);
            }
        }
        if ($url !== '' && preg_match('#^https?://#i', $url)) {
            return redirect()->away($url, 302, $headers);
        }
        return redirect('/favicon.png', 302, $headers); // the default logo shipped with the site
    }
}
