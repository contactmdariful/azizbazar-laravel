<?php

namespace App\Functions;

use App\Services\ResellerApi\Catalog;
use App\Services\ResellerApi\CustomerRisk;
use App\Services\ResellerApi\OrderInput;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Reseller panel → Website orders: orders from the reseller's Shopify store (custom-app token) or from an order CSV
 * file, matched to Aziz Bazar products, checked (money, stock, customer record) and sent with one click.
 * Same order rules as the API (OrderInput, ManageResellers::quote / placeOrder). Premium plan required.
 */
final class ResellerWebsiteOrders
{
    private const SHOPIFY_API = '2024-10';

    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user) { return FunctionContext::fail('Please sign in.', 401); }
        $r = DB::table('resellers')->where('user_id', $c->user->getKey())->first();
        if (! $r || $r->status !== 'approved') { return FunctionContext::fail('Only approved resellers can do this.', 403); }
        $premium = ManageSubscriptions::isPremiumActive($r->id);
        $act = (string) ($b['action'] ?? '');
        if ($act === 'status') { return FunctionContext::ok(['premium' => $premium, 'connections' => self::connections($r->id)]); }
        if (! $premium) { return FunctionContext::fail('Website orders need an active Premium plan.', 403); }
        try {
            return match ($act) {
                'shopify_connect' => self::connect($r, $b),
                'shopify_disconnect' => self::disconnect($r, $b),
                'shopify_orders' => self::shopifyOrders($r, $b),
                'csv_parse' => self::csv($r, $b),
                'preview' => self::preview($r, $b),
                'send' => self::send($r, $b),
                default => FunctionContext::fail('Unknown action'),
            };
        } catch (\Illuminate\Http\Client\ConnectionException) {
            return FunctionContext::fail('Could not reach your Shopify store. Try again in a minute.', 502);
        }
    }

    private static function connections(string $rid): array
    {
        return DB::table('reseller_shop_connections')->where('reseller_id', $rid)->orderBy('created_at')
            ->get(['id', 'platform', 'shop_domain', 'status', 'last_error', 'last_checked_at', 'created_at'])->map(fn ($x) => (array) $x)->all();
    }

    private static function shop(string $s): ?string
    {
        $s = strtolower(trim($s));
        $s = preg_replace('#^https?://#', '', $s);
        $s = explode('/', $s)[0];
        if (preg_match('/^[a-z0-9][a-z0-9-]*$/', $s)) { $s .= '.myshopify.com'; }
        return preg_match('/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/', $s) ? $s : null;
    }

    private static function shopify(string $shop, string $token)
    {
        return Http::withHeaders(['X-Shopify-Access-Token' => $token])->acceptJson()->timeout(20)->baseUrl("https://$shop/admin/api/" . self::SHOPIFY_API);
    }

    private static function connect(object $r, array $b): array
    {
        $shop = self::shop((string) ($b['shop'] ?? ''));
        $token = trim((string) ($b['token'] ?? ''));
        if (! $shop) { return FunctionContext::fail('Enter your store address, e.g. mystore.myshopify.com'); }
        if (! preg_match('/^shp(at|ca|pa)_[A-Za-z0-9]{20,}$/', $token)) { return FunctionContext::fail('Paste the Admin API access token (it starts with shpat_).'); }
        $res = self::shopify($shop, $token)->get('/shop.json');
        if ($res->status() === 401 || $res->status() === 403) { return FunctionContext::fail('Shopify did not accept this token. Check that the app is installed and has the read_orders permission.'); }
        if (! $res->successful()) { return FunctionContext::fail('Shopify answered with an error (HTTP ' . $res->status() . '). Check the store address.'); }
        $probe = self::shopify($shop, $token)->get('/orders.json', ['limit' => 1, 'status' => 'any', 'fields' => 'id']);
        if ($probe->status() === 403) { return FunctionContext::fail('The app needs the read_orders permission (Configuration → Admin API scopes).'); }
        $row = ['access_token' => Crypt::encryptString($token), 'status' => 'active', 'last_error' => null, 'last_checked_at' => now(), 'updated_at' => now()];
        $ex = DB::table('reseller_shop_connections')->where('reseller_id', $r->id)->where('platform', 'shopify')->where('shop_domain', $shop)->first();
        if ($ex) { DB::table('reseller_shop_connections')->where('id', $ex->id)->update($row); }
        else {
            if (DB::table('reseller_shop_connections')->where('reseller_id', $r->id)->count() >= 5) { return FunctionContext::fail('You can connect up to 5 stores.'); }
            DB::table('reseller_shop_connections')->insert($row + ['id' => (string) Str::uuid(), 'reseller_id' => $r->id, 'platform' => 'shopify', 'shop_domain' => $shop, 'created_at' => now()]);
        }
        return FunctionContext::ok(['success' => true, 'shop' => $shop, 'name' => $res->json('shop.name'), 'connections' => self::connections($r->id)]);
    }

    private static function disconnect(object $r, array $b): array
    {
        DB::table('reseller_shop_connections')->where('reseller_id', $r->id)->where('id', (string) ($b['id'] ?? ''))->delete();
        return FunctionContext::ok(['success' => true, 'connections' => self::connections($r->id)]);
    }

    private static function zone(string ...$parts): string
    {
        $t = mb_strtolower(implode(' ', $parts));
        return str_contains($t, 'dhaka') || str_contains($t, 'ঢাকা') ? 'inside_dhaka' : 'outside_dhaka';
    }

    /** Orders already sent, by external_id. */
    private static function sentMap(string $rid, array $refs): array
    {
        if (! $refs) { return []; }
        // The latest attempt of each order (an order Aziz Bazar cancelled can be sent again as ref-r2, ref-r3 …).
        $out = [];
        $rows = DB::table('orders')->where('reseller_id', $rid)->where('is_deleted', 0)
            ->where(function ($w) use ($refs) { $w->whereIn('reseller_external_id', $refs); foreach ($refs as $ref) { $w->orWhere('reseller_external_id', 'like', str_replace(['%', '_'], ['\\%', '\\_'], $ref) . '-r%'); } })
            ->orderBy('created_at')->get(['reseller_external_id', 'order_number', 'status']);
        foreach ($rows as $o) {
            $base = preg_replace('/-r\d+$/', '', $o->reseller_external_id);
            if (in_array($base, $refs, true) || in_array($o->reseller_external_id, $refs, true)) {
                $out[in_array($o->reseller_external_id, $refs, true) ? $o->reseller_external_id : $base] = ['order_number' => $o->order_number, 'status' => $o->status];
            }
        }
        return $out;
    }

    private static function shopifyOrders(object $r, array $b): array
    {
        $con = DB::table('reseller_shop_connections')->where('reseller_id', $r->id)->where('id', (string) ($b['id'] ?? ''))->first();
        if (! $con) { return FunctionContext::fail('Store not found.', 404); }
        $q = ['limit' => 50, 'status' => 'open', 'fulfillment_status' => 'unfulfilled', 'order' => 'created_at desc',
            'fields' => 'id,name,created_at,total_price,total_outstanding,financial_status,note,phone,email,customer,shipping_address,billing_address,line_items,cancelled_at'];
        if (! empty($b['cursor'])) { $q = ['limit' => 50, 'page_info' => (string) $b['cursor'], 'fields' => $q['fields']]; }
        $res = self::shopify($con->shop_domain, Crypt::decryptString($con->access_token))->get('/orders.json', $q);
        if (! $res->successful()) {
            $msg = $res->status() === 401 ? 'Shopify no longer accepts the token — connect the store again.' : 'Shopify answered with an error (HTTP ' . $res->status() . ').';
            DB::table('reseller_shop_connections')->where('id', $con->id)->update(['status' => 'error', 'last_error' => $msg, 'last_checked_at' => now()]);
            return FunctionContext::fail($msg, 502);
        }
        DB::table('reseller_shop_connections')->where('id', $con->id)->update(['status' => 'active', 'last_error' => null, 'last_checked_at' => now()]);
        $next = null;
        if (preg_match('/<[^>]*page_info=([^&>]+)[^>]*>;\s*rel="next"/', (string) $res->header('Link'), $m)) { $next = urldecode($m[1]); }
        $idx = Catalog::matchIndex();
        $orders = [];
        foreach ((array) $res->json('orders') as $o) {
            $a = $o['shipping_address'] ?? $o['billing_address'] ?? [];
            $lines = [];
            foreach ((array) ($o['line_items'] ?? []) as $li) {
                $total = round((float) $li['price'] * (int) $li['quantity'] - (float) ($li['total_discount'] ?? 0), 2);
                $lines[] = ['key' => (string) $li['id'], 'name' => trim(($li['title'] ?? $li['name'] ?? '') . (! empty($li['variant_title']) ? ' - ' . $li['variant_title'] : '')),
                    'sku' => $li['sku'] ?? null, 'quantity' => (int) $li['quantity'], 'total' => $total, 'match' => Catalog::matchLine($idx, $li['sku'] ?? null, $li['name'] ?? null)];
            }
            $total = (float) ($o['total_price'] ?? 0);
            $outstanding = isset($o['total_outstanding']) ? (float) $o['total_outstanding'] : ($o['financial_status'] === 'paid' ? 0.0 : $total);
            $orders[] = [
                'ref' => $con->shop_domain . '#' . $o['id'], 'number' => ltrim((string) ($o['name'] ?? ''), '#'), 'created_at' => $o['created_at'] ?? null,
                'platform' => 'shopify', 'site' => $con->shop_domain,
                'customer' => ['name' => trim(($a['name'] ?? '') ?: trim(($a['first_name'] ?? '') . ' ' . ($a['last_name'] ?? ''))),
                    'phone' => (string) (($a['phone'] ?? '') ?: ($o['phone'] ?? '') ?: ($o['customer']['phone'] ?? '')),
                    'address' => implode(', ', array_filter([$a['address1'] ?? '', $a['address2'] ?? '', $a['city'] ?? '', $a['province'] ?? '', $a['zip'] ?? '']))],
                'zone' => self::zone($a['city'] ?? '', $a['province'] ?? '', $a['address1'] ?? ''),
                'lines' => $lines, 'site_total' => round($total, 2), 'paid' => round(max(0, $total - $outstanding), 2),
                'financial_status' => $o['financial_status'] ?? null, 'note' => (string) ($o['note'] ?? ''),
            ];
        }
        return FunctionContext::ok(['orders' => self::withSent($r->id, $orders), 'next' => $next]);
    }

    private static function withSent(string $rid, array $orders): array
    {
        $sent = self::sentMap($rid, array_column($orders, 'ref'));
        foreach ($orders as &$o) { $o['sent'] = $sent[$o['ref']] ?? null; }
        return $orders;
    }

    /**
     * Order CSV: Shopify's order export (Orders → Export) or the Aziz Bazar template
     * (order, customer_name, phone, address, city, sku, product, quantity, line_total, order_total, paid, note).
     */
    private static function csv(object $r, array $b): array
    {
        $text = (string) ($b['csv'] ?? '');
        if ($text === '' || strlen($text) > 3_000_000) { return FunctionContext::fail('Choose a CSV file up to 3 MB.'); }
        $site = strtolower(preg_replace('#^https?://#', '', trim((string) ($b['site'] ?? ''), " /")));
        if ($site !== '' && ! preg_match('/^[a-z0-9.-]+(:\d+)?$/', $site)) { return FunctionContext::fail('Your website should look like myshop.com'); }
        $text = preg_replace('/^\xEF\xBB\xBF/', '', $text);
        // fgetcsv understands quoted fields with commas and line breaks (Shopify addresses and notes have them)
        $fh = fopen('php://temp', 'r+'); fwrite($fh, $text); rewind($fh);
        $rows = [];
        while (($row = fgetcsv($fh, 0, ',', '"', '')) !== false) { if ($row !== [null]) { $rows[] = $row; } if (count($rows) > 3001) { break; } }
        fclose($fh);
        if (count($rows) < 2) { return FunctionContext::fail('The file has no orders.'); }
        if (count($rows) > 3000) { return FunctionContext::fail('At most 3000 rows per file.'); }
        $head = array_map(fn ($h) => strtolower(trim((string) $h)), array_shift($rows));
        $col = fn (array $row, string ...$names) => (function () use ($row, $names, $head) {
            foreach ($names as $n) { $i = array_search($n, $head, true); if ($i !== false && isset($row[$i]) && trim((string) $row[$i]) !== '') { return trim((string) $row[$i]); } }
            return '';
        })();
        $shopify = in_array('lineitem sku', $head, true) || in_array('lineitem name', $head, true);
        if (! $shopify && ! in_array('order', $head, true)) {
            return FunctionContext::fail('Unknown file. Use the Shopify order export, or the Aziz Bazar template (first column: order).');
        }
        $idx = Catalog::matchIndex();
        $orders = [];
        foreach ($rows as $row) {
            if (count(array_filter($row, fn ($v) => trim((string) $v) !== '')) === 0) { continue; }
            $num = ltrim($shopify ? $col($row, 'name') : $col($row, 'order'), '#');
            if ($num === '') { continue; }
            $key = ($site !== '' ? $site : ($shopify ? 'shopify-csv' : 'csv')) . '#' . $num;
            if (! isset($orders[$key])) {
                $orders[$key] = [
                    'ref' => $key, 'number' => $num, 'created_at' => null, 'platform' => 'csv', 'site' => $site ?: null,
                    'customer' => ['name' => '', 'phone' => '', 'address' => ''], 'zone' => 'outside_dhaka', 'lines' => [], 'site_total' => 0.0, 'paid' => 0.0, 'financial_status' => null, 'note' => '',
                ];
            }
            $o = &$orders[$key];
            if ($shopify) {
                if ($o['customer']['name'] === '') {
                    $o['customer'] = ['name' => $col($row, 'shipping name', 'billing name'), 'phone' => $col($row, 'shipping phone', 'billing phone', 'phone'),
                        'address' => implode(', ', array_filter([$col($row, 'shipping address1', 'billing address1'), $col($row, 'shipping address2'), $col($row, 'shipping city', 'billing city'), $col($row, 'shipping province name', 'shipping province'), $col($row, 'shipping zip')]))];
                    $o['zone'] = self::zone($col($row, 'shipping city', 'billing city'), $col($row, 'shipping province name', 'shipping province'));
                    $o['site_total'] = (float) $col($row, 'total');
                    $fs = strtolower($col($row, 'financial status'));
                    $o['financial_status'] = $fs ?: null;
                    $out = $col($row, 'outstanding balance');
                    $o['paid'] = $out !== '' ? max(0, $o['site_total'] - (float) $out) : ($fs === 'paid' ? $o['site_total'] : 0.0);
                    $o['note'] = $col($row, 'notes');
                }
                $qty = (int) $col($row, 'lineitem quantity');
                $sku = $col($row, 'lineitem sku'); $name = $col($row, 'lineitem name');
                $total = round((float) $col($row, 'lineitem price') * $qty - (float) $col($row, 'lineitem discount'), 2);
            } else {
                if ($o['customer']['name'] === '') {
                    $o['customer'] = ['name' => $col($row, 'customer_name', 'name'), 'phone' => $col($row, 'phone'), 'address' => implode(', ', array_filter([$col($row, 'address'), $col($row, 'city')]))];
                    $o['zone'] = self::zone($col($row, 'city'), $col($row, 'address'));
                    $o['site_total'] = (float) $col($row, 'order_total');
                    $o['paid'] = (float) $col($row, 'paid');
                    $o['note'] = $col($row, 'note');
                }
                $qty = (int) ($col($row, 'quantity') ?: 1);
                $sku = $col($row, 'sku'); $name = $col($row, 'product');
                $total = (float) $col($row, 'line_total');
            }
            if ($qty > 0 && ($sku !== '' || $name !== '')) {
                $o['lines'][] = ['key' => (string) count($o['lines']), 'name' => $name ?: $sku, 'sku' => $sku ?: null, 'quantity' => $qty, 'total' => $total, 'match' => Catalog::matchLine($idx, $sku, $name)];
            }
            unset($o);
        }
        foreach ($orders as &$o) {
            if ($o['site_total'] <= 0) { $o['site_total'] = round(array_sum(array_column($o['lines'], 'total')), 2); }
            $o['paid'] = round(min($o['paid'], $o['site_total']), 2);
        }
        unset($o);
        return FunctionContext::ok(['orders' => self::withSent($r->id, array_values($orders))]);
    }

    private static function input(array $b): array
    {
        $p = is_array($b['order'] ?? null) ? $b['order'] : [];
        $src = in_array($p['source'] ?? '', ['shopify', 'csv'], true) ? $p['source'] : 'csv';
        $p['source'] = $src;
        return $p;
    }

    private static function preview(object $r, array $b): array
    {
        $p = self::input($b);
        [$errors, , , $raw, $zone, $clean, $sale, $paid] = OrderInput::parse($p);
        if ($errors) { return FunctionContext::ok(['ok' => false, 'errors' => $errors, 'risk' => CustomerRisk::lookup((string) ($p['customer']['phone'] ?? ''))]); }
        $me = DB::table('resellers')->where('id', $r->id)->first();
        return FunctionContext::ok(['ok' => true, 'quote' => ManageResellers::quote($me, $zone, $clean, (float) $sale, $paid), 'risk' => CustomerRisk::lookup($raw)]);
    }

    private static function send(object $r, array $b): array
    {
        $p = self::input($b);
        $ext = isset($p['external_id']) ? mb_substr(trim((string) $p['external_id']), 0, 100) : '';
        if ($ext === '') { return FunctionContext::fail('Missing order reference.'); }
        // Already sent? Return that order — unless every earlier attempt was cancelled or returned: then send it again as ref-rN.
        $tries = DB::table('orders')->where('reseller_id', $r->id)
            ->where(fn ($w) => $w->where('reseller_external_id', $ext)->orWhere('reseller_external_id', 'like', str_replace(['%', '_'], ['\\%', '\\_'], $ext) . '-r%'))
            ->get(['reseller_external_id', 'order_number', 'status', 'is_deleted']);
        $live = $tries->first(fn ($o) => ! $o->is_deleted && ! in_array($o->status, ['cancelled', 'returned'], true));
        if ($live) { return FunctionContext::ok(['success' => true, 'duplicate' => true, 'order_number' => $live->order_number]); }
        if ($tries->count() > 0) { $p['external_id'] = mb_substr($ext, 0, 95) . '-r' . ($tries->count() + 1); $ext = $p['external_id']; }
        [$errors, $name, $addr, $raw, $zone, $clean, $sale, $paid, $src] = OrderInput::parse($p);
        if ($errors) { return FunctionContext::fail('Some fields are missing or invalid: ' . implode('; ', array_map(fn ($k, $v) => "$k: $v", array_keys($errors), $errors))); }
        $notes = isset($p['notes']) ? trim(mb_substr((string) $p['notes'], 0, 1000)) : null;
        $me = DB::table('resellers')->where('id', $r->id)->first();
        $res = ManageResellers::placeOrder($me, $name, $addr, $raw, $zone, $clean, (float) $sale, ['notes' => $notes ?: null, 'external_id' => $ext, 'customer_paid' => $paid] + $src);
        if (($res['status'] ?? 500) >= 400) {
            // two clicks at the same time: the unique reference lets only one through — answer with that order
            if ($o = DB::table('orders')->where('reseller_id', $r->id)->where('reseller_external_id', $ext)->first(['order_number'])) {
                return FunctionContext::ok(['success' => true, 'duplicate' => true, 'order_number' => $o->order_number]);
            }
            return $res;
        }
        return FunctionContext::ok(['success' => true, 'order_number' => $res['body']['order_number']]);
    }
}
