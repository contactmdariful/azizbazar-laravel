<?php

namespace App\Functions;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Domain\Writer;
use App\Models\User;
use App\Services\AuthService;
use App\Services\Mailer;
use App\Services\SmsService;
use App\Services\SmsText;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ManageResellers
{
    private const EMAIL = '/^[^\s@]+@[^\s@]+\.[^\s@]+$/';

    private static function s(mixed $v, int $max = 300): string
    {
        return is_string($v) ? mb_substr(trim($v), 0, $max) : '';
    }

    private static function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s.u');
    }

    private static function ts(string $t): int
    {
        return strtotime($t . ' UTC');
    }

    private static function code(): string
    {
        return str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    }

    private static function emailTaken(string $email, ?string $except): bool
    {
        $u = AuthService::findByEmail($email);
        return $u && $u->id !== $except;
    }

    /** sendPhoneCode(): throws RuntimeException with the same customer-facing messages. */
    private static function sendPhoneCode(string $phone, string $code): void
    {
        $cfg = SmsService::config();
        if (! $cfg || empty($cfg['is_enabled']) || empty($cfg['api_key']) || empty($cfg['sender_id'])) { throw new \RuntimeException('SMS service is not set up yet. Please contact support.'); }
        $digits = preg_replace('/\D/', '', $phone);
        if (! str_starts_with($digits, '88')) { $digits = '88' . $digits; }
        $log = fn (array $x) => DB::table('sms_logs')->insert(array_merge(['id' => (string) Str::uuid(), 'phone' => $phone, 'phone_number' => $phone, 'message' => 'Reseller phone verification code',
            'template' => 'reseller_phone_verification', 'type' => 'otp', 'provider' => 'BulkSMSBD'], $x));
        try {
            $res = \Illuminate\Support\Facades\Http::asForm()->timeout(20)->post('https://bulksmsbd.net/api/smsapi', ['api_key' => $cfg['api_key'], 'senderid' => $cfg['sender_id'], 'number' => $digits, 'message' => SmsText::otp($code, 10)]);
            $r = $res->json() ?? ['raw' => $res->body()];
        } catch (\Throwable $e) {
            $r = ['raw' => $e->getMessage()]; $res = null;
        }
        $rc = (string) ($r['response_code'] ?? '');
        if (! $res || ! $res->successful() || ! in_array($rc, ['200', '202'], true)) {
            try { $log(['status' => 'failed', 'provider_response' => json_encode($r), 'error_message' => mb_substr((string) ($r['error_message'] ?? $r['raw'] ?? ($res?->status() ?? 'error')), 0, 300)]); } catch (\Throwable) { }
            if (in_array($rc, ['1011', '1002', '1032'], true)) { throw new \RuntimeException('SMS service is not set up correctly (invalid SMS API key). Please contact support.'); }
            if ($rc === '1007') { throw new \RuntimeException('SMS service balance is empty. Please contact support.'); }
            if (in_array($rc, ['1003', '1031'], true)) { throw new \RuntimeException('SMS sender ID is not approved. Please contact support.'); }
            throw new \RuntimeException(! empty($r['error_message']) ? 'SMS failed: ' . $r['error_message'] : 'Could not send the verification code. Please try again.');
        }
        $log(['status' => 'sent', 'provider_response' => json_encode($r), 'sent_at' => self::now()]);
    }

    private static function resendLeft(?object $last): ?int
    {
        return ($last && time() - self::ts($last->created_at) < 60) ? (int) ceil(60 - (time() - self::ts($last->created_at))) : null;
    }

    /** Shared OTP row check. @return array|null error body */
    private static function checkOtp(string $table, object $otp, string $hash, bool $softErr = true): ?array
    {
        if (self::ts($otp->expires_at) < time()) { DB::table($table)->where('id', $otp->id)->delete(); return ['Code expired. Press Resend code.']; }
        if ($otp->attempts >= 5) { DB::table($table)->where('id', $otp->id)->delete(); return ['Too many attempts. Press Resend code.']; }
        if (! hash_equals($otp->code_hash, $hash)) {
            DB::table($table)->where('id', $otp->id)->update(['attempts' => $otp->attempts + 1]);
            return ['Wrong code, ' . max(0, 4 - $otp->attempts) . ' tries left', max(0, 4 - $otp->attempts)];
        }
        return null;
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? null;
        if ($action === 'register') { return self::register($b); }
        $user = $c->user;
        if (! $user) { return FunctionContext::fail($c->request->header('Authorization') ? 'Unauthorized' : 'No authorization header', 401); }
        if ($action === 'create_order') { return self::createOrder($b, $user); }
        if (in_array($action, ['self_update', 'avatar_update', 'email_verify_request', 'email_verify_confirm', 'email_otp_request', 'email_otp_verify', 'phone_otp_request', 'phone_otp_verify', 'payout_otp_request', 'payout_otp_verify',
            'store_settings_update', 'courier_credentials_list', 'courier_credentials_upsert', 'courier_credentials_delete', 'toggle_own_courier', 'api_key_status', 'api_key_generate', 'api_key_revoke'], true)) {
            return self::selfService($b, $user);
        }
        if (! $c->access()->isStaff()) { return FunctionContext::fail('Only staff can manage resellers', 403); }
        return self::staff($b, $user);
    }

    private static function register(array $b): array
    {
        $email = mb_strtolower(self::s($b['email'] ?? null, 255)); $pw = is_string($b['password'] ?? null) ? $b['password'] : '';
        $name = self::s($b['full_name'] ?? null, 120); $phone = self::s($b['phone'] ?? null, 20); $biz = self::s($b['business_name'] ?? null, 150);
        if (! preg_match(self::EMAIL, $email)) { return FunctionContext::fail('Enter a valid email'); }
        if (strlen($pw) < 6 || strlen($pw) > 72) { return FunctionContext::fail('Password must be at least 6 characters'); }
        if ($name === '' || $biz === '') { return FunctionContext::fail('Full name and business name are required'); }
        if (! preg_match('/^01\d{9}$/', $phone)) { return FunctionContext::fail('Enter a valid 11-digit phone number'); }
        $existing = AuthService::findByEmail($email);
        $created = false;
        if ($existing) {
            if ($existing->email_verified_at || DB::table('resellers')->where('user_id', $existing->id)->exists()) { return FunctionContext::fail('This email is already registered. Please sign in.'); }
            AuthService::setPassword($existing, $pw);
            $existing->email_verified_at = now(); $existing->save();
            $u = $existing;
        } else {
            $u = new User(['email' => $email, 'password' => $pw, 'user_metadata' => ['full_name' => $name]]);
            $u->email_verified_at = now(); $u->save(); $created = true;
        }
        try {
            DB::table('resellers')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'full_name' => $name, 'phone' => $phone, 'email' => $email, 'business_name' => $biz,
                'page_url' => self::s($b['page_url'] ?? null) ?: null, 'address' => self::s($b['address'] ?? null, 500) ?: null, 'nid_number' => self::s($b['nid_number'] ?? null, 40) ?: null, 'status' => 'pending']);
        } catch (\Throwable $e) {
            if ($created) { $u->forceDelete(); }
            return FunctionContext::fail($e->getMessage());
        }
        return FunctionContext::ok(['success' => true]);
    }

    private static function createOrder(array $b, User $user): array
    {
        $me = DB::table('resellers')->where('user_id', $user->id)->first();
        if (! $me || $me->status !== 'approved') { return FunctionContext::fail('Only approved resellers can place orders', 403); }
        $name = self::s($b['customer_name'] ?? null, 120); $addr = self::s($b['customer_address'] ?? null, 500);
        $raw = preg_replace('/\D/', '', self::s($b['customer_phone'] ?? null, 20));
        if ($name === '' || $addr === '') { return FunctionContext::fail('Customer name and address are required'); }
        if (! preg_match('/^01\d{9}$/', $raw)) { return FunctionContext::fail('Enter a valid 11-digit customer phone'); }
        $zone = $b['shipping_zone'] ?? null;
        if (! in_array($zone, ['inside_dhaka', 'outside_dhaka'], true)) { return FunctionContext::fail('Select a delivery area'); }
        $items = is_array($b['items'] ?? null) ? array_slice($b['items'], 0, 50) : [];
        if (! $items) { return FunctionContext::fail('Add at least one product'); }
        $sale = $b['sale_amount'] ?? null;
        if (! is_numeric($sale) || $sale <= 0 || $sale > 10000000) { return FunctionContext::fail('Enter a valid selling price'); }
        return self::placeOrder($me, $name, $addr, $raw, $zone, $items, (float) $sale, ['notes' => self::s($b['notes'] ?? null, 1000) ?: null]);
    }

    /**
     * Shared order-creation core. Used by the authenticated reseller POS flow (createOrder, above)
     * and — Phase 7 — by public, unauthenticated landing-page checkout (see LandingPages::checkout).
     *
     * $reseller null means a plain storefront order with no reseller attribution: no prepaid-balance
     * deduction, no profit/margin bookkeeping, no white-label-courier branching — exactly how an
     * admin-owned landing page's checkout behaves. $reseller non-null reproduces createOrder's
     * original behavior unchanged (prepaid delivery/product-cost reservation, margin floor check,
     * own-courier branching).
     *
     * @param array<int,array{product_id:string,quantity:int|float,variant_id?:string}> $items
     * @param array{notes?:?string,landing_page_id?:?string} $extra
     */
    /** Aziz Bazar delivery charge for a zone (site setting shipping_rates). */
    public static function deliveryCharge(string $zone): float
    {
        $ratesRaw = DB::table('site_settings')->where('key', 'shipping_rates')->value('value');
        $rates = is_string($ratesRaw) ? (json_decode($ratesRaw, true) ?: []) : ($ratesRaw ?: []);
        return (float) ($rates[$zone] ?? ($zone === 'inside_dhaka' ? 60 : 120));
    }

    /**
     * Money the customer already paid the reseller (advance / online payment) on an Aziz Bazar-courier order.
     * The courier collects only the rest, so Aziz Bazar pays the reseller (profit − advance) on delivery. When the
     * advance is larger than the profit, the difference is held from prepaid (given back if the order is cancelled
     * or returned, kept when it is delivered). With the reseller's own courier the advance changes nothing here:
     * their courier collects for them and the full product cost is already prepaid.
     * @return array{profit_paid:float, advance_reserve:float}
     */
    public static function advanceSplit(float $profit, float $paid, bool $ownCourier): array
    {
        if ($ownCourier || $paid <= 0) { return ['profit_paid' => $profit, 'advance_reserve' => 0.0]; }
        $net = round($profit - $paid, 6);
        return $net >= 0 ? ['profit_paid' => $net, 'advance_reserve' => 0.0] : ['profit_paid' => 0.0, 'advance_reserve' => -$net];
    }

    /**
     * The money for an order WITHOUT placing it (same numbers placeOrder uses): items cost, packaging, delivery,
     * profit, what would be reserved from prepaid, and whether it would be accepted right now.
     * @param list<array{product_id:string, variant_id:?string, quantity:int}> $items (already validated)
     */
    public static function quote(object $reseller, string $zone, array $items, float $sale, float $paid = 0.0, bool $selfBooked = false): array
    {
        $ids = array_values(array_unique(array_column($items, 'product_id')));
        $prods = DB::table('products')->whereIn('id', $ids)->get()->keyBy('id');
        $rprices = DB::table('product_reseller_prices')->whereIn('product_id', $ids)->pluck('reseller_price', 'product_id');
        $packaging = (float) (DB::table('reseller_settings')->value('packaging_cost') ?? 0);
        $ratesRaw = DB::table('site_settings')->where('key', 'shipping_rates')->value('value');
        $rates = is_string($ratesRaw) ? (json_decode($ratesRaw, true) ?: []) : ($ratesRaw ?: []);
        $base = 0.0; $problems = [];
        foreach ($items as $k => $it) {
            $p = $prods[$it['product_id']] ?? null;
            if (! $p) { continue; }
            $base += (float) ($rprices[$p->id] ?? $p->price) * $it['quantity'];
            if (! empty($it['variant_id'])) {
                $stock = (int) DB::table('product_variants')->where('id', $it['variant_id'])->value('stock');
                if ($stock < $it['quantity']) { $problems[] = ['code' => 'out_of_stock', 'item' => $k, 'message' => "Not enough stock for {$p->name_en} (only $stock left)"]; }
            }
        }
        $shipping = (float) ($rates[$zone] ?? ($zone === 'inside_dhaka' ? 60 : 120));
        if ($selfBooked) { $shipping = 0.0; } // their own courier: no Aziz Bazar delivery charge
        $profit = $sale - $base - $packaging;
        if ($profit < 0 && ! $selfBooked) { $problems[] = ['code' => 'price_too_low', 'message' => 'Selling price must be at least ৳' . ($base + $packaging)]; }
        $own = $selfBooked || (bool) $reseller->use_own_courier && ManageSubscriptions::isPremiumActive($reseller->id)
            && DB::table('reseller_couriers')->where('reseller_id', $reseller->id)->where('is_active', true)->exists();
        $split = self::advanceSplit($profit, $paid, $own);
        $reserve = ($own ? $base + $packaging : $shipping + $packaging) + $split['advance_reserve'];
        if ($paid > $sale + $shipping + 0.000001) { $problems[] = ['code' => 'paid_too_much', 'message' => 'The customer cannot have paid more than the order total of ৳' . ($sale + $shipping) . '.']; }
        $creditUsed = (float) ($reseller->credit_used ?? 0);
        $creditFree = $selfBooked ? 0 : max(0, (float) ($reseller->credit_limit ?? 0) - $creditUsed); // self-booked parcels need real balance
        if ($creditUsed > 0 && $reseller->credit_due_at && strtotime($reseller->credit_due_at) < time()) {
            $problems[] = ['code' => 'credit_overdue', 'message' => 'Your credit of ৳' . number_format($creditUsed, 2) . ' is overdue.'];
        } elseif ($reserve > (float) $reseller->prepaid_balance + $creditFree + 0.000001) {
            $problems[] = ['code' => 'insufficient_balance', 'message' => 'Prepaid balance is too low: ৳' . number_format($reserve, 2) . ' would be reserved.'];
        }
        $r2 = fn ($v) => round((float) $v, 2);
        return ['can_place' => ! $problems, 'problems' => $problems, 'money' => ['customer_pays' => $r2($sale + $shipping), 'items' => $r2($sale), 'delivery' => $r2($shipping),
            'customer_paid' => $r2($paid), 'courier_collects' => $r2(max(0, $sale + $shipping - $paid)),
            'your_cost' => $r2($base), 'packaging' => $r2($packaging), 'your_profit' => $r2($profit), 'paid_to_you_on_delivery' => $r2($split['profit_paid']),
            'advance_reserved' => $r2($split['advance_reserve']), 'prepaid_reserved' => $r2($reserve), 'own_courier' => $own,
            'prepaid_balance' => $r2($reseller->prepaid_balance), 'credit_available' => $r2($creditFree)]];
    }

    public static function placeOrder(?object $reseller, string $name, string $addr, string $raw, string $zone, array $items, float $sale, array $extra = []): array
    {
        $landingPageId = $extra['landing_page_id'] ?? null;
        $notes = $extra['notes'] ?? null;
        $externalId = $extra['external_id'] ?? null; // reseller's own order id (API), unique per reseller
        $paid = max(0.0, (float) ($extra['customer_paid'] ?? 0)); // already paid by the customer to the reseller
        $source = $extra['source'] ?? ($landingPageId ? 'landing' : ($externalId !== null ? 'api' : ($reseller ? 'panel' : null)));
        $sourceSite = $extra['source_site'] ?? null;
        $externalNumber = $extra['external_number'] ?? null;
        // The reseller already booked this parcel with their own courier: ['provider', 'consignment_id', 'tracking_code'].
        $self = $reseller ? ($extra['self_courier'] ?? null) : null;
        $ids = array_values(array_unique(array_map(fn ($i) => (string) ($i['product_id'] ?? ''), $items)));
        $prods = DB::table('products')->whereIn('id', $ids)->get()->keyBy('id');
        $rprices = DB::table('product_reseller_prices')->whereIn('product_id', $ids)->pluck('reseller_price', 'product_id');
        $packaging = (float) (DB::table('reseller_settings')->value('packaging_cost') ?? 0);
        $ratesRaw = DB::table('site_settings')->where('key', 'shipping_rates')->value('value');
        $rates = is_string($ratesRaw) ? (json_decode($ratesRaw, true) ?: []) : ($ratesRaw ?: []);
        $lines = []; $base = 0.0;
        foreach ($items as $it) {
            $p = $prods[$it['product_id'] ?? ''] ?? null;
            $qty = (int) floor((float) ($it['quantity'] ?? 0));
            if (! $p || ! $p->is_active || ! ($qty >= 1 && $qty <= 999)) { return FunctionContext::fail('Invalid product or quantity'); }
            $rp = (float) ($rprices[$p->id] ?? $p->price);
            $size = $color = $variant = null;
            if (! empty($it['variant_id'])) {
                $v = DB::table('product_variants')->where('id', $it['variant_id'])->first();
                if (! $v || $v->product_id !== $p->id) { return FunctionContext::fail('Invalid variant'); }
                if ($v->stock < $qty) { return FunctionContext::fail("Not enough stock for {$p->name_en}"); }
                $variant = $v;
                $size = $v->size_id ? DB::table('sizes')->where('id', $v->size_id)->value('name') : null;
                $color = $v->color_id ? DB::table('colors')->where('id', $v->color_id)->value('name') : null;
            }
            $base += $rp * $qty;
            $lines[] = compact('p', 'qty', 'rp', 'size', 'color', 'variant');
        }
        $shipping = (float) ($rates[$zone] ?? ($zone === 'inside_dhaka' ? 60 : 120));
        if ($self) { $shipping = 0.0; }
        $profit = $reseller ? ($sale - $base - $packaging) : null;
        if ($reseller && ! $self && $profit < 0) { return FunctionContext::fail('Selling price must be at least ৳' . ($base + $packaging)); }
        $phone = '880' . substr($raw, 1);
        // Phase 8 (white-label courier): a premium reseller who has turned on "ship under your own
        // courier" prepays the FULL product cost upfront instead of the delivery charge — their own
        // courier handles collection and returns, so Aziz Bazar never fronts or collects that money.
        // Re-check premium here (not just the toggle) so a lapsed subscription quietly falls back to
        // the normal Aziz Bazar courier path rather than blocking order creation.
        $useOwnCourier = $self || $reseller && (bool) $reseller->use_own_courier && ManageSubscriptions::isPremiumActive($reseller->id)
            && DB::table('reseller_couriers')->where('reseller_id', $reseller->id)->where('is_active', true)->exists();
        if ($paid > $sale + $shipping + 0.000001) { return FunctionContext::fail('The customer cannot have paid more than the order total of ৳' . ($sale + $shipping)); }
        $split = $reseller ? self::advanceSplit((float) $profit, $paid, $useOwnCourier) : ['profit_paid' => $profit, 'advance_reserve' => 0.0];
        $advanceReserve = $split['advance_reserve'];
        $toReserve = $reseller ? ($useOwnCourier ? $base + $packaging : $shipping + $packaging) + $advanceReserve : 0.0;
        try {
            return DB::transaction(function () use ($reseller, $name, $addr, $phone, $zone, $shipping, $sale, $base, $packaging, $profit, $lines, $notes, $toReserve, $useOwnCourier, $landingPageId, $externalId, $paid, $split, $advanceReserve, $source, $sourceSite, $externalNumber, $self) {
                $me = null;
                if ($reseller) {
                    $me = DB::table('resellers')->where('id', $reseller->id)->lockForUpdate()->first();
                    $creditUsed = (float) ($me->credit_used ?? 0);
                    if ($creditUsed > 0 && $me->credit_due_at && strtotime($me->credit_due_at) < time()) {
                        throw new DomainException('Your credit of ৳' . number_format($creditUsed, 2) . ' is overdue. Top up or move profit to prepaid to repay it, then place the order.');
                    }
                    $short = round(max(0, $toReserve - (float) $me->prepaid_balance), 6);
                    if ($self) {
                        // One parcel, one order: the same courier id cannot be sent twice.
                        if (DB::table('orders')->where('courier_self_booked', true)->where('external_courier', $self['provider'])->where('consignment_id', $self['consignment_id'])
                            ->where('status', '<>', 'cancelled')->where('is_deleted', 0)->exists()) {
                            throw new DomainException("Parcel id {$self['consignment_id']} is already used by another order.");
                        }
                        if ($short > 0) { throw new DomainException('Insufficient prepaid balance for product cost and packaging. Please top up your wallet with at least ৳' . number_format($short, 2) . '. Credit cannot be used for parcels you booked yourself.'); }
                    }
                    if ($short > 0 && $short > max(0, (float) ($me->credit_limit ?? 0) - $creditUsed) + 0.000001) {
                        $what = $useOwnCourier ? 'product cost and packaging' : 'delivery charge';
                        throw new DomainException("Insufficient prepaid balance for $what. Please top up your wallet with at least ৳" . number_format($toReserve, 2) . '.');
                    }
                    if ($toReserve - $short > 0) \App\Domain\Hooks::adjustReseller($me->id, ['prepaid_balance' => -($toReserve - $short)], log: ['type' => 'prepaid_reserve', 'note' => $useOwnCourier ? 'Product cost and packaging reserved for a new order' : 'Delivery charge reserved for a new order']);
                }
                // Overselling fix: the quantity check in the pre-transaction loop above is only a fast,
                // non-authoritative pre-check (nice error message without opening a transaction for an
                // obviously-out-of-stock cart) — two concurrent orders could both pass it against the
                // same last unit. The only race-proof check is here: lock every needed variant row FIRST
                // (in a fixed, id-sorted order so two orders touching the same variants never deadlock
                // against each other), THEN re-verify stock while holding the lock, same as Zabely's
                // product_variants lock-then-check order in PlaceStorefrontOrder::place().
                $variantIds = array_values(array_unique(array_filter(array_map(fn ($l) => $l['variant']->id ?? null, $lines))));
                sort($variantIds);
                $lockedVariants = $variantIds
                    ? DB::table('product_variants')->whereIn('id', $variantIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id')
                    : collect();
                $neededQty = [];
                foreach ($lines as $l) {
                    if ($l['variant']) { $neededQty[$l['variant']->id] = ($neededQty[$l['variant']->id] ?? 0) + $l['qty']; }
                }
                foreach ($neededQty as $vid => $qtyNeeded) {
                    $cur = $lockedVariants[$vid] ?? null;
                    if (! $cur || (int) $cur->stock < $qtyNeeded) {
                        $pname = 'this product';
                        foreach ($lines as $l) { if (($l['variant']->id ?? null) === $vid) { $pname = $l['p']->name_en; break; } }
                        throw new DomainException("Not enough stock for {$pname}");
                    }
                }
                $cust = DB::table('customers')->where('phone', $phone)->first();
                if (! $cust) {
                    $cid = (string) Str::uuid();
                    DB::table('customers')->insert(['id' => $cid, 'name' => $name, 'phone' => $phone, 'address' => $addr]);
                    $cust = DB::table('customers')->where('id', $cid)->first();
                }
                $num = $reseller ? self::resellerOrderNumber() : 'LP-' . gmdate('Ymd') . '-' . str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);
                Ctx::begin(new \App\Gateway\Access(null));
                $row = ['order_number' => $num, 'customer_id' => $cust->id, 'customer_name' => $name, 'customer_phone' => $phone, 'customer_address' => $addr,
                    'shipping_zone' => $zone, 'shipping_cost' => $shipping, 'subtotal' => $sale, 'total' => $sale + $shipping, 'notes' => $notes ?: null, 'status' => 'pending',
                    'landing_page_id' => $landingPageId];
                $row += $reseller
                    ? ['reseller_id' => $me->id, 'reseller_base_amount' => $base, 'reseller_sale_amount' => $sale, 'reseller_packaging_cost' => $packaging,
                        // reseller_profit = what Aziz Bazar credits on delivery (profit minus any advance the reseller already holds)
                        'reseller_profit' => $split['profit_paid'], 'reseller_customer_paid' => $paid, 'reseller_advance_prepaid' => $advanceReserve,
                        'reseller_delivery_prepaid' => $useOwnCourier ? 0 : $toReserve - $advanceReserve, 'reseller_product_prepaid' => $useOwnCourier ? $toReserve : 0,
                        'courier_source' => $useOwnCourier ? 'reseller' : 'aziz_bazar',
                        'admin_notes' => 'Reseller order — ' . $me->business_name . ($landingPageId ? ' (landing page)' : '')
                            . ($externalId !== null ? ' (website' . ($sourceSite ? ' ' . $sourceSite : '') . ($externalNumber ? ' #' . $externalNumber : '') . ')' : '')
                            . ($paid > 0 ? ' · customer already paid the reseller ৳' . number_format($paid, 2) . ', courier collects ৳' . number_format(max(0, $sale + $shipping - $paid), 2) : ''),
                        'reseller_external_id' => $externalId, 'order_source' => $source, 'source_site' => $sourceSite, 'external_number' => $externalNumber]
                    : ['courier_source' => 'aziz_bazar', 'admin_notes' => $landingPageId ? 'Landing page order' : null, 'order_source' => $landingPageId ? 'landing' : null];
                if ($self) {
                    $row = ['courier_self_booked' => true, 'external_courier' => $self['provider'], 'consignment_id' => $self['consignment_id'], 'tracking_code' => $self['tracking_code']] + $row;
                    $row['admin_notes'] .= ' · SELF-BOOKED ' . $self['provider'] . ' parcel ' . $self['consignment_id'] . ': pack and hand over, do not book a courier';
                }
                $o = Writer::insert('orders', $row);
                if ($reseller && ! empty($short)) { \App\Services\ResellerCredit::use($me->id, $short, $o['id'], $num); }
                foreach ($lines as $l) {
                    DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $o['id'], 'product_id' => $l['p']->id, 'product_name' => $l['p']->name_en, 'product_price' => $l['rp'], 'quantity' => $l['qty'],
                        'size' => $l['size'], 'color' => $l['color'], 'total' => $l['rp'] * $l['qty'], 'cost_price' => $l['p']->cost_price ?? null, 'extra_cost' => $l['p']->extra_cost ?? null,
                        // What this line took off the shelf, so a cancel before pickup can give it back (App\Services\OrderStock).
                        'stock_taken_qty' => $l['variant'] ? $l['qty'] : null, 'stock_variant_id' => $l['variant']->id ?? null]);
                    if ($l['variant']) {
                        $cur = DB::table('product_variants')->where('id', $l['variant']->id)->lockForUpdate()->first();
                        Writer::update('product_variants', ['id' => $cur->id], ['stock' => max(0, $cur->stock - $l['qty'])]);
                    }
                }
                DB::table('customers')->where('id', $cust->id)->update(['total_orders' => ($cust->total_orders ?: 0) + 1]);
                return FunctionContext::ok(['success' => true, 'order_id' => $o['id'], 'order_number' => $num, 'profit' => $profit !== null ? ($profit == (int) $profit ? (int) $profit : $profit) : null]);
            });
        } catch (DomainException|\Illuminate\Database\QueryException $e) {
            return FunctionContext::fail($e->getMessage());
        }
    }

    private static function selfService(array $b, User $user): array
    {
        $me = DB::table('resellers')->where('user_id', $user->id)->first();
        if (! $me) { return FunctionContext::fail('Reseller account not found', 404); }
        $act = $b['action'];
        $ok = fn (array $x = []) => FunctionContext::ok(['success' => true] + $x);
        $no = fn (string $m, array $x = []) => FunctionContext::ok(['success' => false, 'error' => $m] + $x);

        if ($act === 'self_update') {
            $n = self::s($b['full_name'] ?? null, 120); $ph = self::s($b['phone'] ?? null, 20); $bz = self::s($b['business_name'] ?? null, 150);
            if ($n === '' || $bz === '') { return FunctionContext::fail('Name and business name are required'); }
            if (! preg_match('/^01\d{9}$/', $ph)) { return FunctionContext::fail('Enter a valid 11-digit phone number'); }
            Writer::update('resellers', ['id' => $me->id], ['full_name' => $n, 'phone' => $ph, 'business_name' => $bz, 'page_url' => self::s($b['page_url'] ?? null) ?: null,
                'address' => self::s($b['address'] ?? null, 500) ?: null] + ($ph !== $me->phone ? ['phone_verified_at' => null] : []));
            return $ok();
        }
        if ($act === 'store_settings_update') {
            $upd = ['store_name' => self::s($b['store_name'] ?? null, 150) ?: null, 'store_address' => self::s($b['store_address'] ?? null, 500) ?: null];
            // The logo is only changed when it is sent (saving the name/address must not wipe it).
            if (array_key_exists('store_logo_url', $b)) {
                $logo = self::s($b['store_logo_url'], 1000);
                if ($logo !== '' && ! preg_match('#^(https?://|/)#i', $logo)) { return FunctionContext::fail('Invalid logo address'); }
                $upd['store_logo_url'] = $logo ?: null;
            }
            Writer::update('resellers', ['id' => $me->id], $upd);
            return $ok();
        }
        // Phase 8 (white-label courier): own courier credentials and the own-courier toggle are
        // premium-only — a reseller on the Free plan always ships through Aziz Bazar's own courier.
        if ($act === 'courier_credentials_list') {
            $rows = DB::table('reseller_couriers')->where('reseller_id', $me->id)->orderBy('code')->get(['id', 'code', 'store_id', 'is_active', 'created_at']);
            return $ok(['couriers' => $rows, 'is_premium' => ManageSubscriptions::isPremiumActive($me->id), 'use_own_courier' => (bool) $me->use_own_courier]);
        }
        if ($act === 'courier_credentials_upsert') {
            if (! ManageSubscriptions::isPremiumActive($me->id)) { return $no('Connecting your own courier account requires an active Premium subscription.'); }
            $code = strtolower(self::s($b['code'] ?? null, 20));
            if (! in_array($code, ['pathao', 'steadfast', 'redx'], true)) { return FunctionContext::fail('Unsupported courier'); }
            $key = self::s($b['api_key'] ?? null, 500);
            if ($key === '') { return FunctionContext::fail('API key is required'); }
            $row = ['reseller_id' => $me->id, 'code' => $code, 'api_key' => $key, 'api_secret' => self::s($b['api_secret'] ?? null, 500) ?: null,
                'store_id' => self::s($b['store_id'] ?? null, 100) ?: null, 'is_active' => true];
            $existing = DB::table('reseller_couriers')->where('reseller_id', $me->id)->where('code', $code)->first();
            if ($existing) {
                Writer::update('reseller_couriers', ['id' => $existing->id], $row);
            } else {
                // reseller_couriers is a brand-new table with no entry in schema_meta.json yet, so
                // Writer::insert() (which reads that file for pk metadata) would fail here — insert
                // raw, same pattern already used for reseller_topups and the Phase 6 subscription tables.
                DB::table('reseller_couriers')->insert($row + ['id' => (string) \Illuminate\Support\Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
            }
            return $ok();
        }
        if ($act === 'courier_credentials_delete') {
            $code = strtolower(self::s($b['code'] ?? null, 20));
            $row = DB::table('reseller_couriers')->where('reseller_id', $me->id)->where('code', $code)->first();
            if ($row) {
                DB::table('reseller_couriers')->where('id', $row->id)->delete();
                if (! DB::table('reseller_couriers')->where('reseller_id', $me->id)->where('is_active', true)->exists()) {
                    Writer::update('resellers', ['id' => $me->id], ['use_own_courier' => false]);
                }
            }
            return $ok();
        }
        if ($act === 'toggle_own_courier') {
            $on = (bool) ($b['on'] ?? false);
            if ($on) {
                if (! ManageSubscriptions::isPremiumActive($me->id)) { return $no('This requires an active Premium subscription.'); }
                if (! DB::table('reseller_couriers')->where('reseller_id', $me->id)->where('is_active', true)->exists()) { return $no('Connect at least one courier account first.'); }
            }
            Writer::update('resellers', ['id' => $me->id], ['use_own_courier' => $on]);
            return $ok(['use_own_courier' => $on]);
        }
        // Phase 9 (reseller product-sync API): a premium reseller's own website authenticates with
        // this key (see ResellerProductsApiController) to pull the reseller-enabled product catalog
        // in one call instead of the reseller adding each product by hand. One active key at a time,
        // same model most API providers use -- generating a new one silently retires the old one.
        if ($act === 'api_key_status') {
            $row = DB::table('reseller_api_keys')->where('reseller_id', $me->id)->whereNull('revoked_at')->orderByDesc('created_at')->first();
            return $ok(['has_key' => (bool) $row, 'key_prefix' => $row->key_prefix ?? null, 'last_used_at' => $row->last_used_at ?? null,
                'created_at' => $row->created_at ?? null, 'is_premium' => ManageSubscriptions::isPremiumActive($me->id)]);
        }
        if ($act === 'api_key_generate') {
            if (! ManageSubscriptions::isPremiumActive($me->id)) { return $no('Generating an API key requires an active Premium subscription.'); }
            $plain = 'rsk_' . bin2hex(random_bytes(20)); // rsk_ + 40 hex chars
            DB::table('reseller_api_keys')->where('reseller_id', $me->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
            DB::table('reseller_api_keys')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $me->id, 'key_prefix' => substr($plain, 0, 12),
                'key_hash' => hash('sha256', $plain), 'created_at' => now(), 'updated_at' => now()]);
            return $ok(['api_key' => $plain, 'key_prefix' => substr($plain, 0, 12)]);
        }
        if ($act === 'api_key_revoke') {
            DB::table('reseller_api_keys')->where('reseller_id', $me->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
            return $ok();
        }
        if ($act === 'avatar_update') {
            $url = self::s($b['avatar_url'] ?? null, 500);
            if (! str_starts_with($url, $user->id . '/')) { return FunctionContext::fail('Invalid profile image path'); }
            Writer::update('resellers', ['id' => $me->id], ['avatar_url' => $url]);
            return $ok();
        }
        $uid = $user->id;
        $code = self::s($b['code'] ?? null, 10);

        if ($act === 'payout_otp_request') {
            if ($me->status !== 'approved') { return $no('Only approved resellers can add payout accounts'); }
            $method = self::s($b['method'] ?? null, 10);
            if (! in_array($method, ['bkash', 'nagad', 'rocket', 'bank'], true)) { return $no('Select a valid account type'); }
            $acc = preg_replace('/\s/', '', self::s($b['account_number'] ?? null, 40));
            $accName = self::s($b['account_name'] ?? null, 120); $bank = self::s($b['bank_name'] ?? null, 120);
            $branch = self::s($b['branch_name'] ?? null, 120); $routing = self::s($b['routing_number'] ?? null, 20);
            if ($method === 'bank') {
                if ($bank === '' || $accName === '' || ! preg_match('/^\d{6,20}$/', $acc)) { return $no('Enter bank name, account holder name and a valid account number'); }
            } elseif (! preg_match('/^01\d{9}$/', $acc)) { return $no('Enter a valid 11-digit wallet number'); }
            $ex = DB::table('reseller_payout_accounts')->where('reseller_id', $me->id)->where('method', $method)->first();
            if ($ex && ! $ex->allow_edit) { return $no('This account is locked. Contact support to request a change.'); }
            $to = $method === 'bank' ? $me->phone : $acc;
            if (! preg_match('/^01\d{9}$/', $to)) { return $no('Save a valid phone number in your profile first'); }
            $last = DB::table('reseller_payout_otps')->where('user_id', $uid)->first();
            if ($left = self::resendLeft($last)) { return FunctionContext::ok(['success' => false, 'resend_in' => $left, 'sent_to' => $to]); }
            $cd = self::code();
            DB::table('reseller_payout_otps')->where('user_id', $uid)->delete();
            DB::table('reseller_payout_otps')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'payload' => json_encode(['method' => $method, 'account_number' => $acc, 'account_name' => $accName ?: null, 'bank_name' => $bank ?: null, 'branch_name' => $branch ?: null, 'routing_number' => $routing ?: null]),
                'sent_to' => $to, 'code_hash' => hash('sha256', "$uid:payout:$cd"), 'expires_at' => now()->utc()->addMinutes(10)->format('Y-m-d H:i:s.u')]);
            try { self::sendPhoneCode($to, $cd); } catch (\Throwable $e) { report($e); }
            return FunctionContext::ok(['success' => true, 'resend_in' => 60, 'sent_to' => $to]);
        }
        if ($act === 'payout_otp_verify') {
            $otp = DB::table('reseller_payout_otps')->where('user_id', $uid)->first();
            if (! $otp) { return $no('No code requested. Press Resend code.'); }
            if ($e = self::checkOtp('reseller_payout_otps', $otp, hash('sha256', "$uid:payout:$code"))) { return $no($e[0]); }
            $p = json_decode($otp->payload, true);
            $ex = DB::table('reseller_payout_accounts')->where('reseller_id', $me->id)->where('method', $p['method'])->first();
            if ($ex && ! $ex->allow_edit) { DB::table('reseller_payout_otps')->where('id', $otp->id)->delete(); return $no('This account is locked. Contact support to request a change.'); }
            $row = $p + ['allow_edit' => 0, 'verified_at' => self::now()];
            if ($ex) { Writer::update('reseller_payout_accounts', ['id' => $ex->id], $row); } else { Writer::insert('reseller_payout_accounts', $row + ['reseller_id' => $me->id]); }
            DB::table('reseller_payout_otps')->where('id', $otp->id)->delete();
            return $ok(['updated' => (bool) $ex]);
        }
        if ($act === 'phone_otp_request') {
            if (! preg_match('/^01\d{9}$/', $me->phone)) { return FunctionContext::fail('Save a valid phone number first'); }
            $last = DB::table('reseller_phone_otps')->where('user_id', $uid)->orderByDesc('created_at')->first();
            if ($left = self::resendLeft($last)) { return FunctionContext::ok(['success' => false, 'resend_in' => $left]); }
            $cd = self::code();
            DB::table('reseller_phone_otps')->where('user_id', $uid)->delete();
            DB::table('reseller_phone_otps')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'phone' => $me->phone, 'code_hash' => hash('sha256', "$uid:{$me->phone}:$cd"), 'expires_at' => now()->utc()->addMinutes(10)->format('Y-m-d H:i:s.u')]);
            try { self::sendPhoneCode($me->phone, $cd); } catch (\Throwable $e) { report($e); }
            return FunctionContext::ok(['success' => true, 'resend_in' => 60]);
        }
        if ($act === 'phone_otp_verify') {
            $otp = DB::table('reseller_phone_otps')->where('user_id', $uid)->first();
            if (! $otp || $otp->phone !== $me->phone) { return $no('No code requested. Press Resend code.'); }
            if ($e = self::checkOtp('reseller_phone_otps', $otp, hash('sha256', "$uid:{$otp->phone}:$code"))) { return $no($e[0], isset($e[1]) ? ['attempts_left' => $e[1]] : []); }
            Writer::update('resellers', ['id' => $me->id], ['phone_verified_at' => self::now()]);
            DB::table('reseller_phone_otps')->where('id', $otp->id)->delete();
            return $ok();
        }
        if ($act === 'email_verify_request') {
            $cur = mb_strtolower($user->email ?: $me->email ?: '');
            if (! preg_match(self::EMAIL, $cur)) { return FunctionContext::fail('Your account does not have a valid email'); }
            $last = DB::table('reseller_email_otps')->where('user_id', $uid)->orderByDesc('created_at')->first();
            if ($left = self::resendLeft($last)) { return FunctionContext::ok(['success' => false, 'resend_in' => $left]); }
            $s = Mailer::settings(); $cd = self::code();
            DB::table('reseller_email_otps')->where('user_id', $uid)->delete();
            DB::table('reseller_email_otps')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'new_email' => $cur, 'code_hash' => hash('sha256', "$uid:$cur:$cd"), 'expires_at' => now()->utc()->addMinutes(10)->format('Y-m-d H:i:s.u')]);
            if ($s && $s->enabled && $s->smtp_host && $s->from_email) {
                $brand = $s->from_name ?: 'Aziz Bazar';
                Mailer::send($cur, "$brand - Email verification code: $cd", Mailer::render($brand, 'Verify your email', "Your verification code is: $cd\n\nThis code expires in 10 minutes."), 'general', $s);
            }
            return FunctionContext::ok(['success' => true, 'resend_in' => 60]);
        }
        if ($act === 'email_verify_confirm') {
            $cur = mb_strtolower($user->email ?: $me->email ?: '');
            $otp = DB::table('reseller_email_otps')->where('user_id', $uid)->first();
            if (! $otp || $otp->new_email !== $cur) { return $no('No code requested. Press Resend code.'); }
            if ($e = self::checkOtp('reseller_email_otps', $otp, hash('sha256', "$uid:$cur:$code"))) { return $no($e[0], isset($e[1]) ? ['attempts_left' => $e[1]] : []); }
            Writer::update('resellers', ['id' => $me->id], ['email_verified_at' => self::now()]);
            DB::table('reseller_email_otps')->where('id', $otp->id)->delete();
            return $ok();
        }
        if ($act === 'email_otp_request') {
            $new = mb_strtolower(self::s($b['new_email'] ?? null, 255));
            if (! preg_match(self::EMAIL, $new)) { return FunctionContext::fail('Enter a valid email'); }
            if ($new === mb_strtolower((string) $user->email)) { return FunctionContext::fail('This is already your email'); }
            if (self::emailTaken($new, $uid)) { return FunctionContext::fail('This email is already used by another account'); }
            $last = DB::table('reseller_email_otps')->where('user_id', $uid)->orderByDesc('created_at')->first();
            if (self::resendLeft($last)) { return FunctionContext::fail('Please wait 60 seconds before requesting a new code', 429); }
            $s = Mailer::settings();
            if (! $s || ! $s->enabled || ! $s->smtp_host || ! $s->from_email) { return FunctionContext::fail('Email service is not set up yet. Please contact support.', 503); }
            $cd = self::code();
            DB::table('reseller_email_otps')->where('user_id', $uid)->delete();
            DB::table('reseller_email_otps')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'new_email' => $new, 'code_hash' => hash('sha256', "$uid:$new:$cd"), 'expires_at' => now()->utc()->addMinutes(10)->format('Y-m-d H:i:s.u')]);
            $brand = $s->from_name ?: 'Aziz Bazar';
            $r = Mailer::send($new, "$brand - Email verification code: $cd", Mailer::render($brand, 'Verify your new email', "Your verification code is: $cd\n\nThis code expires in 10 minutes. If you did not request this, ignore this email."), 'general', $s);
            return $r['sent'] ? $ok() : FunctionContext::fail($r['error'] ?? 'Could not send the code', 502);
        }
        // email_otp_verify
        $otp = DB::table('reseller_email_otps')->where('user_id', $uid)->first();
        if (! $otp) { return FunctionContext::fail('No code requested. Please request a new code.'); }
        if (self::ts($otp->expires_at) < time()) { DB::table('reseller_email_otps')->where('id', $otp->id)->delete(); return FunctionContext::fail('Code expired. Please request a new one.'); }
        if ($otp->attempts >= 5) { DB::table('reseller_email_otps')->where('id', $otp->id)->delete(); return FunctionContext::fail('Too many attempts. Please request a new code.'); }
        if (! hash_equals($otp->code_hash, hash('sha256', "$uid:{$otp->new_email}:$code"))) {
            DB::table('reseller_email_otps')->where('id', $otp->id)->update(['attempts' => $otp->attempts + 1]);
            return FunctionContext::fail('Incorrect code');
        }
        $old = $user->email;
        if (self::emailTaken($otp->new_email, $uid)) { return FunctionContext::fail('This email is already used by another account'); }
        $user->email = $otp->new_email; $user->email_verified_at = now(); $user->save();
        Writer::update('resellers', ['id' => $me->id], ['email' => $otp->new_email, 'email_verified_at' => self::now()]);
        DB::table('reseller_email_otps')->where('id', $otp->id)->delete();
        if ($old) {
            $s = Mailer::settings(); $brand = $s->from_name ?? 'Aziz Bazar';
            Mailer::send($old, "$brand - Your email was changed", Mailer::render($brand, 'Account email changed', "The login email for your reseller account was changed to {$otp->new_email}. If this wasn't you, contact us immediately."), 'general', $s);
        }
        return $ok(['email' => $otp->new_email]);
    }

    private static function staff(array $b, User $user): array
    {
        $action = $b['action'] ?? null;
        if ($action === 'create') {
            $email = $b['email'] ?? null; $pw = $b['password'] ?? null; $phone = $b['phone'] ?? '';
            if (! $email || ! $pw || empty($b['full_name']) || ! $phone || empty($b['business_name'])) { return FunctionContext::fail('Email, password, full name, phone and business name are required'); }
            if (strlen($pw) < 6) { return FunctionContext::fail('Password must be at least 6 characters'); }
            if (! preg_match('/^01\d{9}$/', $phone)) { return FunctionContext::fail('Phone must be a valid 11-digit number starting with 01'); }
            if (! filter_var($email, FILTER_VALIDATE_EMAIL)) { return FunctionContext::fail('Unable to validate email address: invalid format'); }
            if (AuthService::findByEmail($email)) { return FunctionContext::fail('A user with this email address has already been registered'); }
            $st = ($b['status'] ?? null) === 'pending' ? 'pending' : 'approved';
            return DB::transaction(function () use ($b, $email, $pw, $phone, $st) {
                $u = new User(['email' => $email, 'password' => $pw]);
                $u->email_verified_at = now(); $u->save();
                $rid = (string) Str::uuid();
                DB::table('resellers')->insert(['id' => $rid, 'user_id' => $u->id, 'full_name' => $b['full_name'], 'phone' => $phone, 'email' => $email, 'business_name' => $b['business_name'],
                    'page_url' => ($b['page_url'] ?? null) ?: null, 'address' => ($b['address'] ?? null) ?: null, 'nid_number' => ($b['nid_number'] ?? null) ?: null, 'status' => $st, 'approved_at' => $st === 'approved' ? self::now() : null]);
                return FunctionContext::ok(['success' => true, 'reseller_id' => $rid, 'user_id' => $u->id]);
            });
        }
        if ($action === 'detail') {
            $r = DB::table('resellers')->where('id', self::s($b['reseller_id'] ?? null, 64))->first();
            if (! $r) { return FunctionContext::fail('Reseller not found', 404); }
            return self::detail($r);
        }

        if (in_array($action, ['update', 'set_password', 'change_email', 'delete'], true)) {
            $r = DB::table('resellers')->where('id', self::s($b['reseller_id'] ?? null, 64))->first();
            if (! $r) { return FunctionContext::fail('Reseller not found', 404); }
            if ($action === 'update') {
                $n = self::s($b['full_name'] ?? null, 120); $ph = self::s($b['phone'] ?? null, 20); $bz = self::s($b['business_name'] ?? null, 150); $st = self::s($b['status'] ?? null, 20);
                if ($n === '' || $bz === '') { return FunctionContext::fail('Name and business name are required'); }
                if (! preg_match('/^01\d{9}$/', $ph)) { return FunctionContext::fail('Phone must be 11 digits starting with 01'); }
                if (! in_array($st, ['pending', 'approved', 'rejected', 'suspended'], true)) { return FunctionContext::fail('Invalid status'); }
                Writer::update('resellers', ['id' => $r->id], ['full_name' => $n, 'phone' => $ph, 'business_name' => $bz, 'status' => $st, 'page_url' => self::s($b['page_url'] ?? null) ?: null,
                    'address' => self::s($b['address'] ?? null, 500) ?: null, 'nid_number' => self::s($b['nid_number'] ?? null, 40) ?: null, 'admin_note' => self::s($b['admin_note'] ?? null, 1000) ?: null,
                    'approved_at' => $st === 'approved' ? ($r->approved_at ?: self::now()) : $r->approved_at]);
                \App\Domain\Rpc\ResellerAdminRpc::log($r->id, 'profile_updated', $st !== $r->status ? "status: {$r->status} → $st" : null);
                return FunctionContext::ok(['success' => true, 'status_changed' => $st !== $r->status]);
            }
            if ($action === 'set_password') {
                $pw = is_string($b['password'] ?? null) ? $b['password'] : '';
                if (strlen($pw) < 6 || strlen($pw) > 72) { return FunctionContext::fail('Password must be 6-72 characters'); }
                $t = User::find($r->user_id);
                if (! $t) { return FunctionContext::fail('User not found'); }
                AuthService::setPassword($t, $pw); AuthService::revokeAll($t);
                \App\Domain\Rpc\ResellerAdminRpc::log($r->id, 'password_set');
                return FunctionContext::ok(['success' => true]);
            }
            if ($action === 'change_email') {
                $em = mb_strtolower(self::s($b['email'] ?? null, 255));
                if (! preg_match(self::EMAIL, $em)) { return FunctionContext::fail('Enter a valid email'); }
                if (self::emailTaken($em, $r->user_id)) { return FunctionContext::fail('This email is already used by another account'); }
                $t = User::find($r->user_id);
                if ($t) { $t->email = $em; $t->email_verified_at = now(); $t->save(); }
                Writer::update('resellers', ['id' => $r->id], ['email' => $em]);
                \App\Domain\Rpc\ResellerAdminRpc::log($r->id, 'email_changed', $em);
                return FunctionContext::ok(['success' => true]);
            }
            if ((float) $r->wallet_balance > 0 || (float) $r->pending_balance > 0 || (float) $r->total_withdrawn > 0 || (float) $r->prepaid_balance > 0) {
                return FunctionContext::fail('This reseller has balance history. Suspend the account instead of deleting.');
            }
            $hasRoles = DB::table('user_roles')->where('user_id', $r->user_id)->exists();
            try {
                DB::transaction(function () use ($r, $hasRoles) {
                    DB::table('resellers')->where('id', $r->id)->delete();
                    DB::table('reseller_email_otps')->where('user_id', $r->user_id)->delete();
                    DB::table('reseller_phone_otps')->where('user_id', $r->user_id)->delete();
                    if (! $hasRoles) { $t = User::find($r->user_id); $t?->forceDelete(); }
                });
            } catch (\Illuminate\Database\QueryException $e) {
                return FunctionContext::fail('Could not delete this reseller because other records depend on it. Suspend the account instead.');
            }
            return FunctionContext::ok(['success' => true]);
        }
        return FunctionContext::fail('Invalid action');
    }

    /**
     * One aggregated "everything about this reseller" summary for the admin panel's detail view --
     * subscription, orders, landing pages, withdrawals, wallet/prepaid figures -- all pulled from
     * the tables that already own that data (never invented/estimated), so admin can see the full
     * picture for one reseller in a single place instead of hunting across separate admin pages.
     */
    private static function detail(object $r): array
    {
        $sub = DB::table('reseller_subscriptions')->where('reseller_id', $r->id)->whereIn('status', ['active', 'pending'])->orderByDesc('created_at')->first();
        $plan = $sub ? DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->first() : DB::table('reseller_subscription_plans')->where('slug', 'free')->first();

        $orders = DB::table('orders')->where('reseller_id', $r->id);
        $orderStats = (clone $orders)->selectRaw('count(*) as orders_count, coalesce(sum(total),0) as total_sales, coalesce(sum(' . \App\Services\ResellerApi\Orders::PROFIT_SQL . '),0) as total_profit')->first();

        $lpCounts = DB::table('landing_pages')->where('owner_reseller_id', $r->id)->whereNull('deleted_at')
            ->selectRaw("count(*) as total, sum(case when status='published' then 1 else 0 end) as published")->first();

        $withdrawals = DB::table('reseller_withdrawals')->where('reseller_id', $r->id);
        $withdrawalStats = (clone $withdrawals)->selectRaw("count(*) as total_count, sum(case when status='pending' then 1 else 0 end) as pending_count, coalesce(sum(case when status='pending' then amount else 0 end),0) as pending_amount, coalesce(sum(case when status='completed' then amount else 0 end),0) as completed_amount")->first();

        return FunctionContext::ok([
            'reseller' => $r,
            'subscription' => $sub,
            'plan' => $plan,
            'orders' => ['count' => (int) $orderStats->orders_count, 'total_sales' => (float) $orderStats->total_sales, 'total_profit' => (float) $orderStats->total_profit],
            'landing_pages' => ['total' => (int) ($lpCounts->total ?? 0), 'published' => (int) ($lpCounts->published ?? 0)],
            'withdrawals' => [
                'total_count' => (int) ($withdrawalStats->total_count ?? 0),
                'pending_count' => (int) ($withdrawalStats->pending_count ?? 0),
                'pending_amount' => (float) ($withdrawalStats->pending_amount ?? 0),
                'completed_amount' => (float) ($withdrawalStats->completed_amount ?? 0),
            ],
        ]);
    }

    /** Short enough to read out on a phone call, e.g. RS-482913. */
    private static function resellerOrderNumber(): string
    {
        do {
            $number = 'RS-' . random_int(100000, 999999);
        } while (DB::table('orders')->where('order_number', $number)->exists());

        return $number;
    }
}
