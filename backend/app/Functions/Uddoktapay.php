<?php

namespace App\Functions;

use App\Domain\Hooks;
use App\Domain\Writer;
use App\Services\SmsService;
use App\Services\SmsText;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** Port of the uddoktapay edge function. Webhook/verify are re-verified with the gateway (the old function trusted unauthenticated callers). */
final class Uddoktapay
{
    private static function cfg(): ?array
    {
        $v = DB::table('site_settings')->where('key', 'payment_gateway')->value('value');
        $c = is_string($v) ? json_decode($v, true) : $v;
        return is_array($c) ? $c : null;
    }

    private static function gatewayVerify(array $cfg, string $invoice): array
    {
        $url = $cfg['uddoktapay_api_url'] ?? 'https://sandbox.uddoktapay.com/api';
        $r = Http::withHeaders(['RT-UDDOKTAPAY-API-KEY' => $cfg['uddoktapay_api_key']])->acceptJson()->timeout(25)->post(rtrim($url, '/') . '/verify-payment', ['invoice_id' => $invoice]);
        return (array) $r->json();
    }

    /** Live `payments` has no gateway_response/payment_method columns (the old inserts silently failed), so the order id also comes from the gateway's metadata. */
    private static function markPaid(string $invoice, array $gateway, ?string $orderId = null): ?object
    {
        $oid = DB::table('payments')->where('transaction_id', $invoice)->value('order_id') ?: ($gateway['metadata']['order_id'] ?? $orderId);
        if (! $oid || ! DB::table('orders')->where('id', $oid)->exists()) { return null; }
        DB::table('payments')->where('transaction_id', $invoice)->update(['status' => 'completed']);
        Writer::update('orders', ['id' => $oid], ['advance_payment_status' => 'paid', 'payment_transaction_id' => $invoice, 'status' => 'confirmed']);
        return DB::table('orders')->where('id', $oid)->first(['order_number']);
    }

    /** Credits a reseller's prepaid_balance once a topup invoice is confirmed COMPLETED by the gateway. Idempotent. */
    private static function markTopupPaid(string $invoice): ?object
    {
        $topup = DB::table('reseller_topups')->where('invoice_id', $invoice)->first();
        if (! $topup) { return null; }
        if ($topup->status === 'completed') { return $topup; } // already credited — never double-credit
        DB::table('reseller_topups')->where('id', $topup->id)->update(['status' => 'completed', 'updated_at' => now()]);
        Hooks::adjustReseller($topup->reseller_id, ['prepaid_balance' => (float) $topup->amount], log: ['type' => 'prepaid_topup', 'note' => 'Top-up ' . ($topup->invoice_id ?? '')]);
        return $topup;
    }

    /** Activates a pending reseller_subscriptions row once its invoice is confirmed COMPLETED by the gateway. Idempotent. */
    private static function markSubscriptionPaid(string $invoice): ?object
    {
        $sub = DB::table('reseller_subscriptions')->where('invoice_id', $invoice)->first();
        if (! $sub) { return null; }
        if ($sub->status === 'active') { return $sub; } // already activated — never extend twice from one invoice
        $plan = DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->first();
        $days = $plan ? (int) $plan->billing_period_days : 30;
        DB::table('reseller_subscriptions')->where('id', $sub->id)->update([
            'status' => 'active', 'started_at' => now(), 'current_period_end' => now()->addDays(max(1, $days)), 'updated_at' => now(),
        ]);
        return DB::table('reseller_subscriptions')->where('id', $sub->id)->first();
    }

    public static function handle(array $body, FunctionContext $c): array
    {
        $cfg = self::cfg();
        if (! ($cfg['is_enabled'] ?? false)) { return ['status' => 400, 'body' => ['success' => false, 'message' => 'Online payments are not enabled']]; }
        $key = $cfg['uddoktapay_api_key'] ?? null;
        $apiUrl = $cfg['uddoktapay_api_url'] ?? 'https://sandbox.uddoktapay.com/api';
        if (! $key) { return ['status' => 500, 'body' => ['success' => false, 'message' => 'UddoktaPay API key not configured. Please configure it in Settings > Payment Gateway.']]; }
        $action = $body['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');
        $bad = fn (string $m, int $s = 400) => ['status' => $s, 'body' => ['success' => false, 'message' => $m]];
        try {
            if ($action === 'create') {
                $oid = $body['order_id'] ?? null; $amount = $body['amount'] ?? null;
                if (! $oid || ! $amount) { return $bad('Missing required fields'); }
                $webhook = rtrim(config('app.url'), '/') . '/api/functions/uddoktapay/webhook';
                $url = str_ends_with($apiUrl, '/api') ? "$apiUrl/checkout-v2" : rtrim($apiUrl, '/') . '/api/checkout-v2';
                $res = Http::withHeaders(['RT-UDDOKTAPAY-API-KEY' => $key])->acceptJson()->timeout(25)->post($url, array_filter([
                    'full_name' => $body['customer_name'] ?? 'Customer', 'email' => $body['customer_email'] ?? 'customer@example.com', 'amount' => (string) $amount, 'metadata' => ['order_id' => $oid],
                    'redirect_url' => $body['redirect_url'] ?? null, 'return_type' => 'GET', 'cancel_url' => ! empty($body['cancel_url']) ? $body['cancel_url'] . '?order_id=' . $oid : null, 'webhook_url' => $webhook,
                ], fn ($v) => $v !== null));
                $j = (array) $res->json();
                if (($j['status'] ?? false) && ! empty($j['payment_url'])) {
                    DB::table('payments')->insert(['id' => (string) Str::uuid(), 'order_id' => $oid, 'amount' => $amount, 'method' => 'uddoktapay', 'transaction_id' => $j['invoice_id'] ?? null, 'status' => 'pending']);
                    return FunctionContext::ok(['success' => true, 'payment_url' => $j['payment_url'], 'invoice_id' => $j['invoice_id'] ?? null]);
                }
                return $bad($j['message'] ?? 'Failed to create payment');
            }
            if ($action === 'reseller_topup_create') {
                if (! $c->user) { return $bad('Unauthorized', 401); }
                $reseller = DB::table('resellers')->where('user_id', $c->user->getKey())->first();
                if (! $reseller || $reseller->status !== 'approved') { return $bad('Only approved resellers can top up their wallet', 403); }
                $amount = $body['amount'] ?? null;
                if (! is_numeric($amount) || $amount <= 0 || $amount > 1000000) { return $bad('Enter a valid top-up amount'); }
                $amount = (float) $amount;
                $topupId = (string) Str::uuid();
                DB::table('reseller_topups')->insert(['id' => $topupId, 'reseller_id' => $reseller->id, 'amount' => $amount, 'status' => 'pending', 'gateway' => 'uddoktapay', 'created_at' => now(), 'updated_at' => now()]);
                $webhook = rtrim(config('app.url'), '/') . '/api/functions/uddoktapay/webhook';
                $url = str_ends_with($apiUrl, '/api') ? "$apiUrl/checkout-v2" : rtrim($apiUrl, '/') . '/api/checkout-v2';
                $res = Http::withHeaders(['RT-UDDOKTAPAY-API-KEY' => $key])->acceptJson()->timeout(25)->post($url, array_filter([
                    'full_name' => $reseller->full_name ?: 'Reseller', 'email' => $reseller->email ?: 'reseller@example.com', 'amount' => (string) $amount,
                    'metadata' => ['type' => 'reseller_topup', 'reseller_topup_id' => $topupId],
                    'redirect_url' => $body['redirect_url'] ?? null, 'return_type' => 'GET', 'cancel_url' => $body['cancel_url'] ?? null, 'webhook_url' => $webhook,
                ], fn ($v) => $v !== null));
                $j = (array) $res->json();
                if (($j['status'] ?? false) && ! empty($j['payment_url'])) {
                    DB::table('reseller_topups')->where('id', $topupId)->update(['invoice_id' => $j['invoice_id'] ?? null, 'updated_at' => now()]);
                    return FunctionContext::ok(['success' => true, 'payment_url' => $j['payment_url'], 'invoice_id' => $j['invoice_id'] ?? null]);
                }
                DB::table('reseller_topups')->where('id', $topupId)->update(['status' => 'failed', 'updated_at' => now()]);
                return $bad($j['message'] ?? 'Failed to create payment');
            }
            if ($action === 'subscription_checkout_create') {
                if (! $c->user) { return $bad('Unauthorized', 401); }
                $reseller = DB::table('resellers')->where('user_id', $c->user->getKey())->first();
                if (! $reseller || $reseller->status !== 'approved') { return $bad('Only approved resellers can subscribe', 403); }
                $plan = DB::table('reseller_subscription_plans')->where('id', $body['plan_id'] ?? null)->first();
                if (! $plan || ! $plan->is_active) { return $bad('Plan not found', 404); }
                if (! $plan->is_premium || (float) $plan->price <= 0) { return $bad('This plan has no charge. Use subscribe_free instead.'); }
                $existing = DB::table('reseller_subscriptions')->where('reseller_id', $reseller->id)->whereIn('status', ['active', 'pending'])->orderByDesc('created_at')->first();
                if ($existing && $existing->status === 'active' && $existing->plan_id === $plan->id && $existing->current_period_end && strtotime($existing->current_period_end) > time()) {
                    return $bad('You are already subscribed to this plan until ' . date('Y-m-d', strtotime($existing->current_period_end)) . '.');
                }
                // Grandfathered price: a reseller who has subscribed to this exact plan before keeps
                // the price they were originally charged, even if admin has since raised the plan's
                // list price. A reseller new to this plan pays today's live price.
                $chargePrice = ManageSubscriptions::priceFor($reseller->id, $plan);
                $subId = (string) Str::uuid();
                DB::table('reseller_subscriptions')->insert(['id' => $subId, 'reseller_id' => $reseller->id, 'plan_id' => $plan->id, 'price' => $chargePrice, 'status' => 'pending',
                    'auto_renew' => (bool) ($body['auto_renew'] ?? true), 'gateway' => 'uddoktapay', 'created_at' => now(), 'updated_at' => now()]);
                $webhook = rtrim(config('app.url'), '/') . '/api/functions/uddoktapay/webhook';
                $url = str_ends_with($apiUrl, '/api') ? "$apiUrl/checkout-v2" : rtrim($apiUrl, '/') . '/api/checkout-v2';
                $res = Http::withHeaders(['RT-UDDOKTAPAY-API-KEY' => $key])->acceptJson()->timeout(25)->post($url, array_filter([
                    'full_name' => $reseller->full_name ?: 'Reseller', 'email' => $reseller->email ?: 'reseller@example.com', 'amount' => (string) $chargePrice,
                    'metadata' => ['type' => 'subscription', 'subscription_id' => $subId],
                    'redirect_url' => $body['redirect_url'] ?? null, 'return_type' => 'GET', 'cancel_url' => $body['cancel_url'] ?? null, 'webhook_url' => $webhook,
                ], fn ($v) => $v !== null));
                $j = (array) $res->json();
                if (($j['status'] ?? false) && ! empty($j['payment_url'])) {
                    DB::table('reseller_subscriptions')->where('id', $subId)->update(['invoice_id' => $j['invoice_id'] ?? null, 'updated_at' => now()]);
                    return FunctionContext::ok(['success' => true, 'payment_url' => $j['payment_url'], 'invoice_id' => $j['invoice_id'] ?? null]);
                }
                DB::table('reseller_subscriptions')->where('id', $subId)->update(['status' => 'cancelled', 'updated_at' => now()]);
                return $bad($j['message'] ?? 'Failed to create payment');
            }
            if ($action === 'mark_failed') {
                $oid = $body['order_id'] ?? null;
                if (! $oid) { return $bad('Order ID required'); }
                DB::table('orders')->where('id', $oid)->update(['advance_payment_status' => 'failed']);
                DB::table('payments')->where('order_id', $oid)->where('status', 'pending')->update(['status' => 'failed']);
                if (! empty($body['retry_url'])) {
                    $o = DB::table('orders')->where('id', $oid)->first(['id', 'order_number', 'customer_phone', 'advance_payment_amount']);
                    if ($o) {
                        $info = DB::table('site_settings')->where('key', 'site_info')->value('value');
                        $info = is_string($info) ? json_decode($info, true) : $info;
                        $msg = SmsText::paymentFailed($o->order_number, $o->advance_payment_amount ?: 0, $info['name_en'] ?? 'Aziz Bazar', $body['retry_url']);
                        try { SmsService::send($o->customer_phone, $msg, $o->id, $o->order_number); } catch (\Throwable $e) { report($e); }
                    }
                }
                return FunctionContext::ok(['success' => true, 'message' => 'Payment marked as failed and SMS sent']);
            }
            if ($action === 'verify') {
                $inv = $body['invoice_id'] ?? null;
                if (! $inv) { return $bad('Invoice ID required'); }
                $j = self::gatewayVerify($cfg, (string) $inv);
                if (($j['status'] ?? null) === 'COMPLETED') {
                    if (($j['metadata']['type'] ?? null) === 'reseller_topup' || DB::table('reseller_topups')->where('invoice_id', $inv)->exists()) {
                        if ($t = self::markTopupPaid((string) $inv)) {
                            return FunctionContext::ok(['success' => true, 'status' => 'COMPLETED', 'type' => 'reseller_topup', 'amount' => (float) $t->amount]);
                        }
                    } elseif (($j['metadata']['type'] ?? null) === 'subscription' || DB::table('reseller_subscriptions')->where('invoice_id', $inv)->exists()) {
                        if ($s = self::markSubscriptionPaid((string) $inv)) {
                            return FunctionContext::ok(['success' => true, 'status' => 'COMPLETED', 'type' => 'subscription', 'current_period_end' => $s->current_period_end]);
                        }
                    } elseif ($o = self::markPaid((string) $inv, $j)) {
                        return FunctionContext::ok(['success' => true, 'status' => 'COMPLETED', 'order_number' => $o->order_number]);
                    }
                }
                return FunctionContext::ok(['success' => false, 'status' => $j['status'] ?? null, 'message' => $j['message'] ?? null]);
            }
            if ($action === 'webhook') {
                $inv = $body['invoice_id'] ?? null;
                $isTopup = ($body['metadata']['type'] ?? null) === 'reseller_topup' || DB::table('reseller_topups')->where('invoice_id', $inv)->exists();
                $isSubscription = ($body['metadata']['type'] ?? null) === 'subscription' || DB::table('reseller_subscriptions')->where('invoice_id', $inv)->exists();
                if (($body['status'] ?? null) === 'COMPLETED' && $inv && $isTopup) {
                    // Never trust the callback body: confirm the invoice with the gateway first.
                    $j = self::gatewayVerify($cfg, (string) $inv);
                    if (($j['status'] ?? null) === 'COMPLETED') { self::markTopupPaid((string) $inv); }
                } elseif (($body['status'] ?? null) === 'COMPLETED' && $inv && $isSubscription) {
                    // Never trust the callback body: confirm the invoice with the gateway first.
                    $j = self::gatewayVerify($cfg, (string) $inv);
                    if (($j['status'] ?? null) === 'COMPLETED') { self::markSubscriptionPaid((string) $inv); }
                } elseif (($body['status'] ?? null) === 'COMPLETED' && $inv && ! empty($body['metadata']['order_id'])) {
                    // Never trust the callback body: confirm the invoice with the gateway first.
                    $j = self::gatewayVerify($cfg, (string) $inv);
                    if (($j['status'] ?? null) === 'COMPLETED') { self::markPaid((string) $inv, $j, (string) $body['metadata']['order_id']); }
                }
                return FunctionContext::ok(['success' => true]);
            }
            return $bad('Invalid action');
        } catch (\Throwable $e) {
            report($e);
            return $bad($e->getMessage(), 500);
        }
    }
}
