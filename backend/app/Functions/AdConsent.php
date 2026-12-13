<?php

namespace App\Functions;

use App\Services\Meta\Capi;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AdConsent
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! preg_match('/^[0-9a-f-]{36}$/i', (string) ($b['visitor_id'] ?? '')) || ! is_bool($b['advertising'] ?? null) || ! is_bool($b['matching'] ?? null) || ! preg_match('/^[A-Z]{2}$/', (string) ($b['region'] ?? ''))) {
            return FunctionContext::fail('Invalid choices');
        }
        $id = (string) Str::uuid();
        try {
            DB::table('ad_consent_choices')->insert(['id' => $id, 'visitor_id' => $b['visitor_id'], 'advertising' => $b['advertising'] ? 1 : 0, 'matching' => ($b['advertising'] && $b['matching']) ? 1 : 0, 'region' => $b['region'], 'notice_version' => Capi::CONSENT_VERSION]);
        } catch (\Throwable) {
            return FunctionContext::fail('Could not save choices', 500);
        }
        $r = DB::table('ad_consent_choices')->where('id', $id)->first();
        return FunctionContext::ok(['id' => $r->id, 'advertising' => (bool) $r->advertising, 'matching' => (bool) $r->matching, 'region' => $r->region, 'notice_version' => $r->notice_version,
            'created_at' => \Carbon\Carbon::parse($r->created_at, 'UTC')->format('Y-m-d\TH:i:s.uP')]);
    }
}
