<?php

namespace App\Functions;

use App\Services\SmsService;

final class SendSms
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user && ! $c->system) { return FunctionContext::fail('Missing Authorization header', 401); }
        if (! $c->isStaff()) { return FunctionContext::fail('Admin access required', 401); }
        if (! is_string($b['phone'] ?? null) || ! is_string($b['message'] ?? null) || $b['phone'] === '') { return FunctionContext::fail('Phone and message are required'); }
        $r = SmsService::send($b['phone'], $b['message'], $b['order_id'] ?? null, $b['order_number'] ?? null);
        return ['status' => $r['status'], 'body' => $r['body']];
    }
}
