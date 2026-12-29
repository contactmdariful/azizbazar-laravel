<?php

namespace App\Services\ResellerApi;

use App\Functions\ManageResellers;

/** Checks an order body from a reseller's website (API, WordPress plugin, Shopify, CSV): same rules everywhere. */
final class OrderInput
{
    /**
     * Validate an order body (shared by POST /orders and /orders/preview).
     * Price: send sale_amount (items, without delivery) OR customer_total (everything your customer was charged for
     * these items including delivery; sale_amount = customer_total − Aziz Bazar delivery charge).
     * customer_paid: what the customer already paid you (advance / online); the courier collects the rest.
     * @return array{0: array, 1: string, 2: string, 3: string, 4: ?string, 5: array, 6: mixed, 7: float, 8: array}
     */
    public static function parse(array $b): array
    {
        $errors = [];
        $c = is_array($b['customer'] ?? null) ? $b['customer'] : [];
        $name = trim(mb_substr((string) ($c['name'] ?? ''), 0, 120));
        $addr = trim(mb_substr((string) ($c['address'] ?? ''), 0, 500));
        $raw = preg_replace('/\D/', '', (string) ($c['phone'] ?? ''));
        if (str_starts_with($raw, '880')) { $raw = substr($raw, 2); }
        if ($name === '') { $errors['customer.name'] = 'Required'; }
        if (mb_strlen($addr) < 5) { $errors['customer.address'] = 'Enter the full delivery address'; }
        if (! preg_match('/^01[3-9]\d{8}$/', $raw)) { $errors['customer.phone'] = 'Must be a Bangladeshi mobile number like 01712345678'; }
        $zone = $b['shipping_zone'] ?? null;
        if (! in_array($zone, ['inside_dhaka', 'outside_dhaka'], true)) { $errors['shipping_zone'] = 'Must be inside_dhaka or outside_dhaka'; }
        $items = is_array($b['items'] ?? null) ? array_values($b['items']) : [];
        if (! $items) { $errors['items'] = 'Add at least one item'; }
        if (count($items) > 50) { $errors['items'] = 'At most 50 items per order'; }
        // Already booked with the reseller's own courier? Then Aziz Bazar only packs and hands over the parcel.
        $self = null;
        if (isset($b['courier']) && $b['courier'] !== '' && $b['courier'] !== []) {
            $cr = is_array($b['courier']) ? $b['courier'] : [];
            $provider = strtolower(trim((string) ($cr['provider'] ?? '')));
            $cid = trim((string) ($cr['consignment_id'] ?? ''));
            $tc = trim((string) ($cr['tracking_code'] ?? ''));
            if (! preg_match('/^[a-z0-9][a-z0-9 ._-]{1,59}$/', $provider)) { $errors['courier.provider'] = 'Courier name, e.g. steadfast, pathao or redx'; }
            if (! preg_match('/^[A-Za-z0-9_-]{3,100}$/', $cid)) { $errors['courier.consignment_id'] = 'The parcel / consignment id your courier gave you (letters, numbers, - or _)'; }
            if ($tc !== '' && ! preg_match('/^[A-Za-z0-9_-]{3,100}$/', $tc)) { $errors['courier.tracking_code'] = 'The tracking code your courier gave you (letters, numbers, - or _)'; }
            $self = ['provider' => $provider, 'consignment_id' => $cid, 'tracking_code' => $tc !== '' ? $tc : $cid];
        }
        $sale = $b['sale_amount'] ?? null;
        $total = $b['customer_total'] ?? null;
        if (($sale === null || $sale === '') && $total !== null && $total !== '') {
            if (! is_numeric($total) || $total <= 0 || $total > 10000000) { $errors['customer_total'] = 'What your customer pays in total for these items including delivery, in BDT'; }
            elseif (isset($errors['shipping_zone'])) { $sale = null; }
            else {
                $sale = round((float) $total - ($self ? 0 : ManageResellers::deliveryCharge($zone)), 2);
                if ($sale <= 0) { $errors['customer_total'] = 'Must be more than the Aziz Bazar delivery charge of ৳' . ManageResellers::deliveryCharge($zone); }
            }
        } elseif (! is_numeric($sale) || $sale <= 0 || $sale > 10000000) { $errors['sale_amount'] = 'The amount your customer pays for the items (without delivery), in BDT. Or send customer_total instead.'; }
        $paid = $b['customer_paid'] ?? 0;
        if ($paid === null || $paid === '') { $paid = 0; }
        if (! is_numeric($paid) || $paid < 0 || $paid > 10000000) { $errors['customer_paid'] = 'What your customer already paid you (advance or online payment), 0 if nothing'; $paid = 0; }
        $site = isset($b['source_site']) ? strtolower(trim(mb_substr((string) $b['source_site'], 0, 190))) : '';
        $site = preg_replace('#^https?://#', '', rtrim($site, '/'));
        if ($site !== '' && ! preg_match('/^[a-z0-9.-]+(:\d+)?(\/[\w.\/-]*)?$/', $site)) { $errors['source_site'] = 'Your website domain, e.g. myshop.com'; $site = ''; }
        $num = isset($b['external_number']) ? trim(mb_substr((string) $b['external_number'], 0, 100)) : '';
        $src = ['source_site' => $site ?: null, 'external_number' => $num !== '' ? $num : null];
        if ($self) { $src['self_courier'] = $self; }
        if (isset($b['source']) && in_array($b['source'], ['api', 'shopify', 'csv'], true)) { $src['source'] = $b['source']; }

        // Each item must be a reseller product; products with sizes/colours need variant_id.
        $clean = [];
        if ($items && count($items) <= 50) {
            $pids = array_values(array_unique(array_map(fn ($i) => (string) ($i['product_id'] ?? ''), $items)));
            $allowed = Catalog::base()->whereIn('p.id', $pids)->pluck('p.id')->flip();
            $vars = Catalog::variants($pids);
            foreach ($items as $k => $it) {
                $pid = (string) ($it['product_id'] ?? ''); $vid = isset($it['variant_id']) && $it['variant_id'] !== '' ? (string) $it['variant_id'] : null;
                $qty = $it['quantity'] ?? null;
                if (! isset($allowed[$pid])) { $errors["items.$k.product_id"] = 'Unknown product, or not available to resellers'; continue; }
                if (! is_int($qty) && ! (is_string($qty) && ctype_digit($qty)) || (int) $qty < 1 || (int) $qty > 999) { $errors["items.$k.quantity"] = 'Whole number from 1 to 999'; continue; }
                $pv = $vars[$pid] ?? [];
                if ($pv && $vid === null && count($pv) === 1) { $vid = $pv[0]['id']; } // single stock record: no choice to make
                if ($pv && $vid === null) { $errors["items.$k.variant_id"] = 'This product has sizes/colours: send variant_id'; continue; }
                if ($vid !== null && ! in_array($vid, array_column($pv, 'id'), true)) { $errors["items.$k.variant_id"] = 'This variant does not belong to the product'; continue; }
                $clean[] = ['product_id' => $pid, 'variant_id' => $vid, 'quantity' => (int) $qty];
            }
        }
        return [$errors, $name, $addr, $raw, $zone, $clean, $sale, (float) $paid, $src];
    }
}
