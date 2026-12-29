<?php

namespace App\Http\Controllers;

use App\Domain\Rpc\ResellerSelfRpc;
use App\Functions\ManageResellers;
use App\Functions\ManageSubscriptions;
use App\Services\ResellerApi\Catalog;
use App\Services\ResellerApi\CatalogExport;
use App\Services\ResellerApi\Orders;
use App\Services\ResellerApi\Webhooks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reseller API v1 — https://azizbazar.com/api/reseller/v1
 *
 * Used by resellers' own websites (custom code, the WordPress plugin, scripts) to pull the reseller catalogue,
 * keep stock and prices in sync, and send their customers' orders to Aziz Bazar. Public documentation:
 * /developers (frontend) and /api/reseller/v1/openapi.json. Orders go through ManageResellers::placeOrder, so the
 * money rules are exactly the panel's.
 */
class ResellerApiV1Controller extends Controller
{
    public const PER_MINUTE = 300;

    private ?object $reseller = null;
    private ?object $key = null;
    private string $requestId = '';

    // ------------------------------------------------------------------ plumbing

    private function error(int $status, string $code, string $message, array $details = [], array $headers = []): JsonResponse
    {
        $body = ['error' => ['code' => $code, 'message' => $message] + ($details ? ['details' => $details] : [])];
        return $this->json($body, $status, $headers);
    }

    private function json(array $body, int $status = 200, array $headers = []): JsonResponse
    {
        $headers['X-Request-Id'] = $this->requestId ?: (string) Str::uuid();
        if ($this->key) { self::countUsage($this->key->id, $status >= 400); }
        if ($this->key) {
            $k = 'resapi:' . $this->key->id;
            $headers += ['X-RateLimit-Limit' => self::PER_MINUTE, 'X-RateLimit-Remaining' => max(0, RateLimiter::remaining($k, self::PER_MINUTE))];
        }
        return response()->json($body, $status, $headers, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    }

    /** Daily request / error counters per key (shown in the panels). */
    private static function countUsage(string $keyId, bool $error): void
    {
        try {
            $day = now('Asia/Dhaka')->toDateString();
            $q = DB::table('reseller_api_usage')->where('key_id', $keyId)->where('day', $day);
            $upd = ['requests' => DB::raw('requests + 1')] + ($error ? ['errors' => DB::raw('errors + 1')] : []);
            if (! (clone $q)->update($upd)) {
                DB::table('reseller_api_usage')->insertOrIgnore(['key_id' => $keyId, 'day' => $day, 'requests' => 1, 'errors' => $error ? 1 : 0]);
            }
        } catch (\Throwable) {
            // counters must never break an API call
        }
    }

    /** Resolve the API key → approved, Premium reseller. Returns an error response, or null when OK. */
    private function auth(Request $r): ?JsonResponse
    {
        $this->requestId = (string) Str::uuid();
        $auth = (string) $r->header('Authorization', '');
        $plain = str_starts_with($auth, 'Bearer ') ? trim(substr($auth, 7)) : trim((string) ($r->header('X-Api-Key') ?: $r->header('X-Reseller-Api-Key', '')));
        if ($plain === '') { return $this->error(401, 'missing_api_key', 'Send your API key as "Authorization: Bearer rsk_...". Create one in your reseller panel → API & integrations.'); }
        $this->key = DB::table('reseller_api_keys')->where('key_hash', hash('sha256', $plain))->whereNull('revoked_at')->first();
        if (! $this->key) { return $this->error(401, 'invalid_api_key', 'This API key is not valid or was revoked. Create a new key in your reseller panel.'); }
        $k = 'resapi:' . $this->key->id;
        if (RateLimiter::tooManyAttempts($k, self::PER_MINUTE)) {
            $wait = RateLimiter::availableIn($k);
            return $this->error(429, 'rate_limited', "Too many requests. Try again in {$wait} seconds.", [], ['Retry-After' => $wait]);
        }
        RateLimiter::hit($k, 60);
        $this->reseller = DB::table('resellers')->where('id', $this->key->reseller_id)->first();
        if (! $this->reseller || $this->reseller->status !== 'approved') { return $this->error(403, 'account_inactive', 'Your reseller account is not active. Contact Aziz Bazar support.'); }
        if (! ManageSubscriptions::isPremiumActive($this->reseller->id)) { return $this->error(403, 'premium_required', 'The API needs an active Premium plan. Renew it in your reseller panel → Plan & billing.'); }
        if (! $this->key->last_used_at || strtotime($this->key->last_used_at) < time() - 60) {
            DB::table('reseller_api_keys')->where('id', $this->key->id)->update(['last_used_at' => now()]);
        }
        return null;
    }

    private function guard(Request $r, callable $fn): Response
    {
        if ($err = $this->auth($r)) { return $err; }
        try {
            return $fn();
        } catch (\Throwable $e) {
            report($e);
            return $this->error(500, 'server_error', 'Something went wrong on our side. Please try again; if it keeps happening, contact support with this request id.');
        }
    }

    private static function page(Request $r): array
    {
        $per = (int) ($r->query('per_page') ?: 50);
        return [max(1, (int) ($r->query('page') ?: 1)), max(1, min(100, $per))];
    }

    private function paged(array $data, int $page, int $per, int $total): JsonResponse
    {
        $pages = (int) ceil($total / $per);
        return $this->json(['data' => $data, 'meta' => ['page' => $page, 'per_page' => $per, 'total' => $total, 'total_pages' => $pages, 'has_more' => $page < $pages]]);
    }

    private static function since(Request $r): ?string
    {
        $s = $r->query('updated_since');
        if (! $s) { return null; }
        try { return \Carbon\CarbonImmutable::parse($s)->utc()->format('Y-m-d H:i:s'); } catch (\Throwable) { return null; }
    }

    // ------------------------------------------------------------------ account

    public function me(Request $r): Response
    {
        return $this->guard($r, function () {
            $me = $this->reseller;
            $sub = ManageSubscriptions::current($me->id);
            $planName = $sub ? DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->value('name') : null;
            $credit = max(0, (float) ($me->credit_limit ?? 0) - (float) ($me->credit_used ?? 0));
            return $this->json(['data' => [
                'reseller_id' => $me->id,
                'business_name' => $me->business_name,
                'store_name' => $me->store_name ?: $me->business_name,
                'plan' => ['premium' => true, 'name' => $planName ?: 'Premium', 'renews_or_ends_at' => ! empty($sub->current_period_end) ? gmdate('Y-m-d\TH:i:s\Z', strtotime($sub->current_period_end)) : null, 'auto_renew' => (bool) ($sub->auto_renew ?? false)],
                'balances' => ['prepaid' => round((float) $me->prepaid_balance, 2), 'pending_profit' => round((float) $me->pending_balance, 2), 'withdrawable' => round((float) $me->wallet_balance, 2), 'credit_available' => round($credit, 2)],
                'rules' => self::rules(),
                'api_key' => ['prefix' => $this->key->key_prefix, 'label' => $this->key->label ?? null, 'created_at' => gmdate('Y-m-d\TH:i:s\Z', strtotime($this->key->created_at))],
            ]]);
        });
    }

    private static function rules(): array
    {
        $rates = ResellerSelfRpc::shippingRates();
        return [
            'currency' => 'BDT',
            'packaging_cost' => Catalog::packaging(),
            'delivery_charges' => ['inside_dhaka' => $rates['inside_dhaka'], 'outside_dhaka' => $rates['outside_dhaka']],
            'min_selling_price' => 'For each order, sale_amount must be at least the sum of your_cost × quantity plus packaging_cost.',
            'prepaid' => 'Each order reserves the delivery charge plus packaging from your prepaid balance (or the product cost plus packaging if you ship with your own courier). It is given back if the order is cancelled before pickup.',
            'self_booked' => 'Booked the parcel with your own courier? Send courier {provider, consignment_id, tracking_code}: your_cost plus packaging_cost is taken from your prepaid balance (no delivery charge, no credit). It is given back only if the order is cancelled before we hand the parcel to your courier.',
        ];
    }

    public function shipping(Request $r): Response
    {
        return $this->guard($r, fn () => $this->json(['data' => self::rules() + ['zones' => [
            ['code' => 'inside_dhaka', 'name' => 'Inside Dhaka city', 'charge' => self::rules()['delivery_charges']['inside_dhaka']],
            ['code' => 'outside_dhaka', 'name' => 'Outside Dhaka (rest of Bangladesh)', 'charge' => self::rules()['delivery_charges']['outside_dhaka']],
        ]]]));
    }

    // ------------------------------------------------------------------ catalogue

    public function products(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            [$page, $per] = self::page($r);
            $q = Catalog::base();
            if ($since = self::since($r)) {
                // reseller_product_state records every content/stock/price change (see ProductWatch), incl. ones that do not touch products.updated_at.
                $q->where(fn ($w) => $w->where('p.updated_at', '>', $since)->orWhere('prp.updated_at', '>', $since)
                    ->orWhereExists(fn ($e) => $e->from('reseller_product_state as st')->whereColumn('st.product_id', 'p.id')
                        ->where(fn ($x) => $x->where('st.content_changed_at', '>', $since)->orWhere('st.inv_changed_at', '>', $since))));
            }
            if ($cat = trim((string) $r->query('category'))) {
                $q->whereExists(fn ($e) => $e->from('product_categories as pc')->join('categories as c', 'c.id', '=', 'pc.category_id')->whereColumn('pc.product_id', 'p.id')
                    ->where(fn ($w) => $w->where('c.id', $cat)->orWhere('c.slug', $cat)->orWhere('c.parent_id', $cat)));
            }
            if ($s = trim((string) $r->query('search'))) {
                $like = '%' . str_replace(['%', '_'], ['\%', '\_'], $s) . '%';
                $q->where(fn ($w) => $w->where('p.name_en', 'like', $like)->orWhere('p.sku', 'like', $like));
            }
            if ($r->has('ids')) { $q->whereIn('p.id', array_slice(array_filter(explode(',', (string) $r->query('ids'))), 0, 100)); }
            if (filter_var($r->query('in_stock'), FILTER_VALIDATE_BOOLEAN)) {
                $q->where(fn ($w) => $w->whereNotExists(fn ($e) => $e->from('product_variants as v')->whereColumn('v.product_id', 'p.id'))
                    ->orWhereExists(fn ($e) => $e->from('product_variants as v')->whereColumn('v.product_id', 'p.id')->where('v.stock', '>', 0)));
            }
            $total = (clone $q)->count();
            $rows = $q->orderBy('p.name_en')->orderBy('p.id')->forPage($page, $per)->get(Catalog::columns());
            return $this->paged(Catalog::present($rows), $page, $per, $total);
        });
    }

    public function product(Request $r, string $id): Response
    {
        return $this->guard($r, function () use ($id) {
            $row = Catalog::base()->where(fn ($w) => $w->where('p.id', $id)->orWhere('p.slug', $id))->first(Catalog::columns());
            if (! $row) { return $this->error(404, 'not_found', 'Product not found, or it is not available to resellers.'); }
            return $this->json(['data' => Catalog::present(collect([$row]))[0]]);
        });
    }

    /**
     * Light stock/price feed. With ids: every id gets an answer, unavailable ones as available:false (so shops
     * can hide them). With updated_since: every product whose stock or price changed, or that was added or
     * removed, after that time.
     */
    public function inventory(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            $ids = array_values(array_unique(array_slice(array_filter(array_map('trim', explode(',', (string) $r->query('ids')))), 0, 100)));
            $since = self::since($r);
            if (! $ids && ! $since) { return $this->error(422, 'validation_failed', 'Send ids (comma separated, up to 100) or updated_since.'); }
            if (! $ids) {
                $ids = DB::table('reseller_product_state')->where('inv_changed_at', '>', $since)->orderBy('inv_changed_at')->limit(500)->pluck('product_id')->all();
            }
            return $this->json(['data' => Catalog::inventory($ids), 'meta' => ['generated_at' => gmdate('Y-m-d\TH:i:s\Z')]]);
        });
    }

    public function categories(Request $r): Response
    {
        return $this->guard($r, function () {
            $counts = DB::table('product_categories as pc')->joinSub(Catalog::base()->select('p.id'), 'rp', 'rp.id', '=', 'pc.product_id')
                ->selectRaw('pc.category_id, count(*) as c')->groupBy('pc.category_id')->pluck('c', 'category_id');
            $all = DB::table('categories')->where('is_active', true)->orderBy('sort_order')->orderBy('name_en')->get(['id', 'name_en', 'slug', 'parent_id', 'image_url']);
            $used = [];
            foreach ($all as $c) { if (($counts[$c->id] ?? 0) > 0) { $used[$c->id] = true; if ($c->parent_id) { $used[$c->parent_id] = true; } } }
            $data = $all->filter(fn ($c) => isset($used[$c->id]))->map(fn ($c) => ['id' => $c->id, 'name' => $c->name_en, 'slug' => $c->slug, 'parent_id' => $c->parent_id,
                'image' => Catalog::absUrl($c->image_url), 'product_count' => (int) ($counts[$c->id] ?? 0)])->values()->all();
            return $this->json(['data' => $data]);
        });
    }

    public function export(Request $r, string $format): Response
    {
        if ($err = $this->auth($r)) { return $err; }
        $rule = in_array($r->query('pricing'), CatalogExport::PRICING, true) ? $r->query('pricing') : 'suggested';
        $value = (float) $r->query('value', 0);
        $csv = $format === 'shopify' ? CatalogExport::shopify($rule, $value, (string) $r->query('vendor', '')) : CatalogExport::woocommerce($rule, $value);
        return response($csv, 200, ['Content-Type' => 'text/csv; charset=UTF-8', 'Content-Disposition' => 'attachment; filename="azizbazar-' . $format . '-products.csv"']);
    }

    // ------------------------------------------------------------------ orders

    private function orderQuery()
    {
        return DB::table('orders')->where('reseller_id', $this->reseller->id)->where('is_deleted', 0);
    }

    private function findOrder(string $ref): ?array
    {
        $q = $this->orderQuery();
        if (str_starts_with($ref, 'ext:')) { $q->where('reseller_external_id', substr($ref, 4)); }
        else { $q->where(fn ($w) => $w->where('id', $ref)->orWhere('order_number', $ref)); }
        $o = $q->first();
        return $o ? (array) $o : null;
    }

    public function orders(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            [$page, $per] = self::page($r);
            $q = $this->orderQuery()->where('status', '<>', 'abandoned');
            if ($since = self::since($r)) { $q->where('updated_at', '>', $since); }
            if ($ext = $r->query('external_id')) { $q->where('reseller_external_id', (string) $ext); }
            $stage = (string) $r->query('stage', '');
            if ($r->query('status')) { $q->whereIn('status', explode(',', (string) $r->query('status'))); }
            if ($stage !== '') {
                if (! in_array($stage, Orders::STAGES, true)) { return $this->error(422, 'validation_failed', 'Unknown stage.', ['stage' => Orders::STAGES]); }
                $all = $q->orderByDesc('created_at')->limit(2000)->get()->map(fn ($o) => (array) $o)->filter(fn ($o) => Orders::stage($o) === $stage)->values()->all();
                return $this->paged(Orders::present(array_slice($all, ($page - 1) * $per, $per)), $page, $per, count($all));
            }
            $total = (clone $q)->count();
            $rows = $q->orderByDesc('created_at')->orderBy('id')->forPage($page, $per)->get()->map(fn ($o) => (array) $o)->all();
            return $this->paged(Orders::present($rows), $page, $per, $total);
        });
    }

    public function order(Request $r, string $ref): Response
    {
        return $this->guard($r, function () use ($ref) {
            $o = $this->findOrder($ref);
            return $o ? $this->json(['data' => Orders::present([$o])[0]]) : $this->error(404, 'not_found', 'Order not found.');
        });
    }

    public function createOrder(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            $b = $r->json()->all();
            $idem = trim((string) $r->header('Idempotency-Key', ''));
            $ext = isset($b['external_id']) && $b['external_id'] !== '' && $b['external_id'] !== null ? mb_substr(trim((string) $b['external_id']), 0, 100) : null;
            if (strlen($idem) > 120) { return $this->error(422, 'validation_failed', 'Idempotency-Key must be at most 120 characters.'); }
            $hash = hash('sha256', json_encode($b));

            // A retried request (same external_id or Idempotency-Key) returns the order it created the first time.
            if ($ext !== null && ($o = $this->findOrder('ext:' . $ext))) {
                return $this->json(['data' => Orders::present([$o])[0], 'meta' => ['duplicate' => true]], 200);
            }
            if ($idem !== '') {
                $prev = DB::table('reseller_api_idempotency')->where('reseller_id', $this->reseller->id)->where('idem_key', $idem)->first();
                if ($prev) {
                    if ($prev->request_hash !== $hash) { return $this->error(409, 'idempotency_conflict', 'This Idempotency-Key was already used with a different request body.'); }
                    if ($prev->order_id && ($o = $this->findOrder($prev->order_id))) { return $this->json(['data' => Orders::present([$o])[0], 'meta' => ['duplicate' => true]], 200); }
                }
            }

            [$errors, $name, $addr, $raw, $zone, $clean, $sale, $paid, $src] = $this->parseOrder($b);
            if ($errors) { return $this->error(422, 'validation_failed', 'Some fields are missing or invalid.', $errors); }

            $notes = isset($b['notes']) ? trim(mb_substr((string) $b['notes'], 0, 1000)) : null;
            $res = ManageResellers::placeOrder($this->reseller, $name, $addr, $raw, $zone, $clean, (float) $sale,
                ['notes' => $notes ?: null, 'external_id' => $ext, 'customer_paid' => $paid] + $src);
            if (($res['status'] ?? 500) >= 400) {
                $msg = (string) ($res['body']['error'] ?? 'Order could not be placed');
                // A concurrent duplicate external_id hits the unique index: answer with the order that won.
                if ($ext !== null && ($o = $this->findOrder('ext:' . $ext))) { return $this->json(['data' => Orders::present([$o])[0], 'meta' => ['duplicate' => true]], 200); }
                $code = match (true) {
                    str_contains($msg, 'Insufficient prepaid') => 'insufficient_balance',
                    str_contains($msg, 'already used by another order') => 'duplicate_parcel',
                    str_contains($msg, 'overdue') => 'credit_overdue',
                    str_contains($msg, 'stock') => 'out_of_stock',
                    str_contains($msg, 'Selling price') => 'price_too_low',
                    str_contains($msg, 'already paid') || str_contains($msg, 'cannot have paid') => 'paid_too_much',
                    default => 'order_rejected',
                };
                return $this->error(422, $code, $msg);
            }
            $orderId = $res['body']['order_id'];
            if ($idem !== '') {
                DB::table('reseller_api_idempotency')->insertOrIgnore(['id' => (string) Str::uuid(), 'reseller_id' => $this->reseller->id, 'idem_key' => $idem, 'request_hash' => $hash, 'order_id' => $orderId, 'created_at' => now()]);
            }
            return $this->json(['data' => Orders::present([$this->findOrder($orderId)])[0]], 201, ['Location' => url('/api/reseller/v1/orders/' . $orderId)]);
        });
    }

    /** Validate an order body (shared by POST /orders and /orders/preview). */
    private function parseOrder(array $b): array
    {
        return \App\Services\ResellerApi\OrderInput::parse($b);
    }

    /** Check an order and see its money without placing it (nothing is charged or reserved). */
    public function previewOrder(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            [$errors, , , , $zone, $clean, $sale, $paid, $src] = $this->parseOrder($r->json()->all());
            if ($errors) { return $this->error(422, 'validation_failed', 'Some fields are missing or invalid.', $errors); }
            return $this->json(['data' => ManageResellers::quote($this->reseller, $zone, $clean, (float) $sale, $paid, isset($src['self_courier']))]);
        });
    }

    /**
     * A customer's delivery record before you send their order: deliveries and returns across couriers
     * (the same check as Fraud Checker in the panel) and their orders with Aziz Bazar. Counts only.
     */
    public function customerRisk(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            $out = \App\Services\ResellerApi\CustomerRisk::lookup((string) $r->query('phone', ''));
            if ($out === null) { return $this->error(422, 'validation_failed', 'Send phone as a Bangladeshi mobile number like 01712345678.', ['phone' => 'Invalid']); }
            return $this->json(['data' => $out]);
        });
    }

    /**
     * Tell us what your courier reports for a parcel you booked yourself (we cannot track your courier account).
     * Only after Aziz Bazar has handed it over. It never moves money.
     */
    public function courierStatus(Request $r, string $ref): Response
    {
        return $this->guard($r, function () use ($r, $ref) {
            $o = $this->findOrder($ref);
            if (! $o) { return $this->error(404, 'not_found', 'Order not found.'); }
            if (empty($o['courier_self_booked'])) { return $this->error(422, 'not_self_booked', 'Aziz Bazar tracks this parcel itself; you only report parcels you booked with your own courier.'); }
            $map = ['in_transit' => 'in_transit', 'out_for_delivery' => 'out_for_delivery', 'hold' => 'hold', 'delivered' => 'delivered', 'return_in_transit' => 'return_in_transit', 'returned' => 'returned_to_merchant'];
            $s = (string) $r->input('status', '');
            if (! isset($map[$s])) { return $this->error(422, 'validation_failed', 'Unknown status.', ['status' => array_keys($map)]); }
            if (($o['courier_status'] ?? null) === $map[$s]) { return $this->json(['data' => Orders::present([$o])[0]]); }
            if ($o['status'] !== 'shipped') { return $this->error(422, 'not_handed_over', in_array($o['status'], ['delivered', 'returned', 'cancelled'], true) ? 'This order is already ' . $o['status'] . '.' : 'We have not handed this parcel to your courier yet.'); }
            \App\Domain\Ctx::begin(new \App\Gateway\Access(null));
            DB::transaction(fn () => \App\Domain\Writer::update('orders', ['id' => $o['id']], ['courier_status' => $map[$s], 'courier_status_at' => \App\Domain\Dt::now()]
                + (in_array($s, ['delivered', 'returned'], true) ? ['status' => $s] : [])));
            return $this->json(['data' => Orders::present([$this->findOrder($o['id'])])[0]]);
        });
    }

    /**
     * Cancel an order. Before Aziz Bazar has confirmed it, it is cancelled at once (prepaid reservation and
     * stock are given back). After that, a cancellation request goes to the Aziz Bazar team.
     */
    public function cancelOrder(Request $r, string $ref): Response
    {
        return $this->guard($r, function () use ($r, $ref) {
            $o = $this->findOrder($ref);
            if (! $o) { return $this->error(404, 'not_found', 'Order not found.'); }
            $reason = trim(mb_substr((string) $r->input('reason', ''), 0, 300));
            if ($o['status'] === 'cancelled') { return $this->json(['data' => Orders::present([$o])[0], 'meta' => ['result' => 'already_cancelled']]); }
            $user = DB::table('users')->where('id', $this->reseller->user_id)->first();
            \App\Domain\Ctx::begin(new \App\Gateway\Access($user->id ?? null));
            $direct = $o['status'] === 'pending' && (empty($o['consignment_id']) || ! empty($o['courier_self_booked'])) && empty($o['is_on_hold']);
            if ($direct) {
                $done = DB::transaction(function () use ($o, $reason) {
                    $cur = DB::table('orders')->where('id', $o['id'])->lockForUpdate()->first();
                    if ($cur->status !== 'pending' || (! empty($cur->consignment_id) && empty($cur->courier_self_booked))) { return false; } // confirmed meanwhile: ask the team instead
                    \App\Domain\Ctx::begin(new \App\Gateway\Access(null)); // system write (the reseller may not edit order status directly)
                    \App\Domain\Writer::update('orders', ['id' => $o['id']], ['status' => 'cancelled', 'cancel_reason' => mb_substr('Cancelled by reseller (website)' . ($reason !== '' ? ': ' . $reason : ''), 0, 500)]);
                    \App\Domain\Ctx::begin(new \App\Gateway\Access($this->reseller->user_id));
                    return true;
                });
                if ($done) { return $this->json(['data' => Orders::present([$this->findOrder($o['id'])])[0], 'meta' => ['result' => 'cancelled']]); }
            }
            if (in_array($o['status'], ['delivered', 'returned'], true)) { return $this->error(422, 'not_cancellable', 'This order is already ' . $o['status'] . '.'); }
            try {
                DB::transaction(fn () => ResellerSelfRpc::reseller_order_note_add(['_order_id' => $o['id'], '_note' => 'CANCELLATION REQUESTED by the customer on the website' . ($reason !== '' ? ': ' . $reason : '.'), '_for' => 'team']));
            } catch (\App\Domain\DomainException $e) {
                return $this->error(422, 'validation_failed', $e->getMessage());
            }
            return $this->json(['data' => Orders::present([$this->findOrder($o['id'])])[0], 'meta' => ['result' => 'requested']], 202);
        });
    }

    public function addNote(Request $r, string $ref): Response
    {
        return $this->guard($r, function () use ($r, $ref) {
            $o = $this->findOrder($ref);
            if (! $o) { return $this->error(404, 'not_found', 'Order not found.'); }
            $for = $r->input('for', 'team');
            if (! in_array($for, ['team', 'rider'], true)) { return $this->error(422, 'validation_failed', 'for must be team or rider'); }
            $note = trim((string) $r->input('text', ''));
            if ($note === '' || mb_strlen($note) > 1000) { return $this->error(422, 'validation_failed', 'text is required (up to 1000 characters)'); }
            $user = DB::table('users')->where('id', $this->reseller->user_id)->first();
            \App\Domain\Ctx::begin(new \App\Gateway\Access($user->id ?? null));
            try {
                $res = DB::transaction(fn () => ResellerSelfRpc::reseller_order_note_add(['_order_id' => $o['id'], '_note' => $note, '_for' => $for]));
            } catch (\App\Domain\DomainException|\DomainException $e) {
                return $this->error(422, 'validation_failed', $e->getMessage());
            }
            return $this->json(['data' => Orders::present([$this->findOrder($o['id'])])[0], 'meta' => ['sent_to_courier' => (bool) ($res['sent_to_courier'] ?? false)]], 201);
        });
    }

    // ------------------------------------------------------------------ webhook settings

    private function hookBody(object $h, bool $withSecret = false): array
    {
        return ['id' => $h->id, 'url' => $h->url, 'active' => (bool) $h->is_active, 'consecutive_failures' => (int) $h->consecutive_failures,
            'events' => array_merge(Webhooks::PRODUCT_EVENTS, Webhooks::ORDER_EVENTS)] + ($withSecret ? ['secret' => $h->secret] : ['secret_hint' => substr($h->secret, 0, 10) . '…']);
    }

    private function findHook(Request $r): ?object
    {
        $q = DB::table('reseller_webhooks')->where('reseller_id', $this->reseller->id);
        if ($id = $r->input('id', $r->query('id'))) { return $q->where('id', (string) $id)->first(); }
        if ($url = $r->input('url', $r->query('url'))) { return $q->where('url', trim((string) $url))->first(); }
        return null;
    }

    /** Your webhooks (one per website). */
    public function webhook(Request $r): Response
    {
        return $this->guard($r, fn () => $this->json(['data' => Webhooks::all($this->reseller->id)->map(fn ($h) => $this->hookBody($h))->values()->all()]));
    }

    /**
     * Create or update the webhook for one URL (matched by URL, or by id when sent). The signing secret is
     * returned when the webhook is created or when rotate_secret is true. Other webhooks are not touched.
     */
    public function saveWebhook(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            $url = trim((string) $r->input('url', ''));
            if ($bad = Webhooks::validateUrl($url)) { return $this->error(422, 'validation_failed', $bad, ['url' => $bad]); }
            $existing = $r->input('id') ? $this->findHook($r) : DB::table('reseller_webhooks')->where('reseller_id', $this->reseller->id)->where('url', $url)->first();
            if ($r->input('id') && ! $existing) { return $this->error(404, 'not_found', 'Webhook not found.'); }
            try {
                $h = Webhooks::save($this->reseller->id, $url, $r->input('active', true) !== false, (bool) $r->input('rotate_secret', false), $existing->id ?? null);
            } catch (\DomainException $e) {
                return $this->error(422, 'limit_reached', $e->getMessage());
            }
            return $this->json(['data' => $this->hookBody($h, ! $existing || $r->input('rotate_secret'))], $existing ? 200 : 201);
        });
    }

    public function deleteWebhook(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            $h = $this->findHook($r);
            if (! $h) { return $this->error(404, 'not_found', 'Send the id or url of one of your webhooks.'); }
            Webhooks::remove($this->reseller->id, $h->id);
            return $this->json(['data' => ['deleted' => true, 'id' => $h->id]]);
        });
    }

    public function testWebhook(Request $r): Response
    {
        return $this->guard($r, function () use ($r) {
            $h = $this->findHook($r);
            if (($r->input('id') || $r->input('url')) && ! $h) { return $this->error(404, 'not_found', 'Webhook not found.'); }
            return $this->json(['data' => Webhooks::test($this->reseller->id, $h->id ?? null)]);
        });
    }

    // ------------------------------------------------------------------ public

    public function openapi(): Response
    {
        $spec = json_decode((string) file_get_contents(resource_path('openapi/reseller-v1.json')), true);
        $spec['servers'] = [['url' => rtrim((string) config('app.url'), '/') . '/api/reseller/v1']];
        return response()->json($spec, 200, ['Access-Control-Allow-Origin' => '*'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
