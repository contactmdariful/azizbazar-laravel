<?php

namespace App\Functions;

use App\Services\Meta\Capi;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class MetaCapiFn
{
    public static function handle(array $b, FunctionContext $c): array
    {
        $name = $b['event_name'] ?? null; $eid = $b['event_id'] ?? null;
        if (! $name || ! $eid || ! is_string($name) || strlen($name) > 60) { return FunctionContext::fail('event_name and event_id are required'); }
        $user = (array) ($b['user_data'] ?? []); $custom = (array) ($b['custom_data'] ?? []);
        $consent = Capi::consent($b['consent_choice_id'] ?? null);
        if (! $consent) { return FunctionContext::fail('Advertising permission is required', 403); }
        $permitted = $consent['matching'] ? $user : ['fbp' => $user['fbp'] ?? null, 'fbc' => $user['fbc'] ?? null];
        $cfg = Capi::config();
        if (! $cfg) { return FunctionContext::fail('Meta tracking config not found', 404); }
        if ($name === 'Purchase' && ! (($b['test_mode'] ?? false) && ! empty($cfg['test_event_code']))) {
            return FunctionContext::ok(['success' => false, 'error' => 'Purchase is sent automatically when an order is confirmed (set a Test Event Code to test).']);
        }
        $req = $c->request;
        $ip = $req->header('cf-connecting-ip') ?: trim(explode(',', (string) $req->header('x-forwarded-for'))[0] ?? '') ?: ($req->ip() ?? '');
        $ua = $b['client_user_agent'] ?? ($req->userAgent() ?? '');
        $order = is_string($custom['order_uuid'] ?? null) ? $custom['order_uuid'] : null;
        if ($name === 'OrderPlaced' && $order) {
            $o = DB::table('orders')->where('id', $order)->first(['id', 'created_at']);
            if ($o && time() - strtotime($o->created_at . ' UTC') < 1800 && ! DB::table('order_tracking')->where('order_id', $o->id)->exists()) {
                DB::table('order_tracking')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'fbp' => $user['fbp'] ?? null, 'fbc' => $user['fbc'] ?? null, 'client_ip' => $ip ?: null, 'user_agent' => $ua ?: null,
                    'event_source_url' => $b['event_source_url'] ?? null, 'external_id' => $consent['matching'] ? ($user['external_id'] ?? null) : null, 'consent_choice_id' => $b['consent_choice_id'], 'placed_event_id' => $eid]);
            }
        }
        unset($custom['order_uuid']);
        if (array_key_exists('value', $custom)) {
            $v = is_numeric($custom['value']) ? (float) $custom['value'] : 0;
            if ($v > 0) { $custom['value'] = $v == (int) $v ? (int) $v : $v; } else { unset($custom['value']); }
        }
        if (empty($cfg['server_capi_enabled'])) { return FunctionContext::ok(['message' => 'Server CAPI is disabled']); }
        if (empty($cfg['pixel_id']) || empty($cfg['capi_access_token'])) { return FunctionContext::fail('Pixel ID or Access Token not configured'); }
        $event = ['event_name' => $name, 'event_time' => $b['event_time'] ?? time(), 'event_id' => $eid, 'action_source' => 'website', 'event_source_url' => $b['event_source_url'] ?? '',
            'user_data' => Capi::userData($permitted + ['client_ip_address' => $ip, 'client_user_agent' => $ua])];
        if ($custom) { $event['custom_data'] = $custom; }
        $latest = Capi::consent($b['consent_choice_id']);
        if (! $latest) { return FunctionContext::fail('Advertising permission was withdrawn', 403); }
        if (! $latest['matching']) { $event['user_data'] = Capi::userData(['fbp' => $user['fbp'] ?? null, 'fbc' => $user['fbc'] ?? null, 'client_ip_address' => $ip, 'client_user_agent' => $ua]); }
        $res = Capi::send($cfg, $event);
        return FunctionContext::ok(['success' => $res['ok'], 'status' => $res['status'], 'meta_response' => $res['body']], $res['ok'] ? 200 : 502);
    }
}
