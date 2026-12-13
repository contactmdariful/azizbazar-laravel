<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\DomainException;
use App\Domain\OrderService;
use Illuminate\Support\Facades\DB;

final class ReportRpc
{
    private const REASONS = ['customer_refused', 'later_delivery', 'customer_unavailable', 'phone_unreachable', 'incorrect_address', 'delivery_attempt_failed', 'parcel_damaged'];

    /** Staff-only: arg `o` is the order row (as the old SQL function took the orders row type). */
    public static function order_has_pickup_evidence(array $a): mixed
    {
        Ctx::require('orders.view');
        $o = $a['o'] ?? null;
        if (! is_array($o) || empty($o['id'])) { throw new DomainException('Order is required', '22023'); }
        $row = DB::table('orders')->where('id', $o['id'])->first();
        return $row ? OrderService::pickupEvidence((array) $row) : false;
    }

    public static function pickup_reconciliation(array $a): mixed
    {
        Ctx::require('orders.view');
        $out = [];
        foreach (DB::table('orders')->where('is_deleted', 0)->where('pickup_status', 'picked_up')->cursor() as $o) {
            $o = (array) $o;
            if (! OrderService::pickupEvidence($o)) {
                $out[] = ['id' => $o['id'], 'order_number' => $o['order_number'], 'status' => $o['status'], 'pickup_source' => $o['pickup_source'], 'courier_status_raw' => $o['courier_status_raw']];
            }
        }
        return $out;
    }

    public static function logistics_report(array $a): mixed
    {
        if (! Ctx::access()->hasPermission('reports.view')) { throw new DomainException('Not allowed', '42501'); }
        $from = Dt::db($a['_from']); $to = Dt::db($a['_to']);
        $o = DB::table('orders')->where('is_deleted', 0)->where('status', '<>', 'abandoned')->where('created_at', '>=', $from)->where('created_at', '<=', $to)->get();
        $ids = $o->pluck('id')->all();
        $c = fn (callable $f) => $o->filter($f)->count();
        $ri = DB::table('order_return_items as ri')->join('order_returns as r', 'r.id', '=', 'ri.return_id')->leftJoin('order_items as oi', 'oi.id', '=', 'ri.order_item_id')
            ->whereIn('r.order_id', $ids)->get(['ri.damaged_qty', 'ri.quarantine_qty', 'ri.missing_qty', 'oi.cost_price', 'oi.product_price', 'oi.id as oiid']);
        $refusedNotes = DB::table('order_courier_notes')->whereIn('order_id', $ids)->where('reason', 'customer_refused')->pluck('order_id')->flip();
        return [
            'pending_pickup' => $c(fn ($x) => in_array($x->status, ['confirmed', 'shipped'], true) && $x->fulfillment_status !== 'none' && $x->pickup_status !== 'picked_up'),
            'handed_to_courier' => $c(fn ($x) => $x->pickup_status === 'picked_up'),
            'delivered' => $c(fn ($x) => $x->status === 'delivered'),
            'failed_deliveries' => $c(fn ($x) => $x->courier_status === 'delivery_failed'),
            'customer_refused' => $c(fn ($x) => $x->courier_status === 'customer_refused' || isset($refusedNotes[$x->id])),
            'returns_in_transit' => $c(fn ($x) => in_array($x->return_status, ['expected', 'in_transit', 'returned_to_merchant'], true)),
            'awaiting_inspection' => $c(fn ($x) => in_array($x->return_status, ['inspection_pending', 'inspected'], true)),
            'damaged_returns' => $c(fn ($x) => in_array($x->return_status, ['damaged', 'missing_item', 'disputed'], true)),
            'damaged_units' => (int) $ri->sum(fn ($r) => $r->damaged_qty + $r->quarantine_qty),
            'missing_units' => (int) $ri->sum('missing_qty'),
            'loss_value_actual' => self::n($ri->filter(fn ($r) => $r->oiid && $r->cost_price !== null)->sum(fn ($r) => ($r->damaged_qty + $r->missing_qty) * (float) $r->cost_price)),
            'loss_value_estimate' => self::n($ri->filter(fn ($r) => $r->oiid && $r->cost_price === null)->sum(fn ($r) => ($r->damaged_qty + $r->missing_qty) * (float) $r->product_price)),
            'delivery_charge_actual' => self::n($o->filter(fn ($x) => $x->courier_delivery_charge !== null)->sum(fn ($x) => (float) $x->courier_delivery_charge)),
            'delivery_charge_actual_count' => $c(fn ($x) => $x->courier_delivery_charge !== null),
            'delivery_charge_estimate' => self::n($o->filter(fn ($x) => $x->courier_delivery_charge === null && $x->pickup_status === 'picked_up')->sum(fn ($x) => (float) $x->shipping_cost)),
            'return_charge_actual' => self::n($o->filter(fn ($x) => $x->courier_return_charge !== null)->sum(fn ($x) => (float) $x->courier_return_charge)),
            'return_charge_actual_count' => $c(fn ($x) => $x->courier_return_charge !== null),
            'returns_without_charge' => $c(fn ($x) => $x->return_status !== 'none' && $x->courier_return_charge === null),
        ];
    }

    private static function n(float $v): int|float
    {
        return $v == (int) $v ? (int) $v : round($v, 6);
    }

    public static function courier_outcomes_report(array $a): mixed
    {
        Ctx::require('reports.view');
        if (empty($a['_from']) || empty($a['_to']) || Dt::db($a['_from']) > Dt::db($a['_to'])) { throw new DomainException('Select a valid date range', '22023'); }
        $q = DB::table('orders as o')->leftJoin('couriers as c', 'c.id', '=', 'o.courier_id')->where('o.is_deleted', 0)->where('o.status', '<>', 'abandoned')
            ->where('o.created_at', '>=', Dt::db($a['_from']))->where('o.created_at', '<=', Dt::db($a['_to']))->select('o.*', 'c.name as courier_name_x');
        if (! empty($a['_courier_id'])) { $q->where('o.courier_id', $a['_courier_id']); }
        $rows = $q->get()->map(fn ($r) => (array) $r)->all();
        $ids = array_column($rows, 'id');
        $rets = DB::table('order_returns')->whereIn('order_id', $ids)->get()->groupBy('order_id');
        $notes = DB::table('order_courier_notes')->whereIn('order_id', $ids)->whereIn('reason', self::REASONS)->get()->groupBy('order_id');
        $cohort = [];
        foreach ($rows as $r) {
            $r['courier_name'] = $r['courier_name_x'] ?? 'Unassigned';
            $r['flags'] = OrderRpc::courier_report_flags($r);
            $rr = $rets[$r['id']] ?? collect();
            $r['received'] = $rr->contains(fn ($x) => $x->received_at !== null);
            $r['settled'] = $rr->contains(fn ($x) => $x->disposition_applied_at !== null);
            $cohort[] = $r;
        }
        $cnt = fn (callable $f) => count(array_filter($cohort, $f));
        $summary = [
            'total' => count($cohort), 'picked_up' => $cnt(fn ($r) => $r['flags']['picked_up']), 'awaiting_pickup' => $cnt(fn ($r) => $r['flags']['awaiting_pickup']),
            'delivered' => $cnt(fn ($r) => $r['flags']['delivered']), 'partial_delivered' => $cnt(fn ($r) => $r['flags']['partial_delivered']), 'cancelled' => $cnt(fn ($r) => $r['flags']['cancelled']),
            'cancelled_before_pickup' => $cnt(fn ($r) => $r['flags']['cancelled'] && ! $r['flags']['picked_up']), 'cancelled_after_pickup' => $cnt(fn ($r) => $r['flags']['cancelled'] && $r['flags']['picked_up']),
            'returns' => $cnt(fn ($r) => $r['flags']['returning']), 'received_returns' => $cnt(fn ($r) => $r['received']), 'settled_returns' => $cnt(fn ($r) => $r['settled']),
            'problem_orders' => $cnt(fn ($r) => $r['flags']['problem']),
        ];
        $by = [];
        foreach ($cohort as $r) {
            $k = ($r['courier_id'] ?? '') . '|' . $r['courier_name'];
            $by[$k] ??= ['courier_id' => $r['courier_id'], 'courier_name' => $r['courier_name'], 'total' => 0, 'picked_up' => 0, 'delivered' => 0, 'partial_delivered' => 0, 'cancelled' => 0, 'returns' => 0, 'received_returns' => 0, 'problem_orders' => 0];
            $b = &$by[$k];
            $b['total']++;
            $b['picked_up'] += (int) $r['flags']['picked_up']; $b['delivered'] += (int) $r['flags']['delivered']; $b['partial_delivered'] += (int) $r['flags']['partial_delivered'];
            $b['cancelled'] += (int) $r['flags']['cancelled']; $b['returns'] += (int) $r['flags']['returning']; $b['received_returns'] += (int) $r['received']; $b['problem_orders'] += (int) $r['flags']['problem'];
            unset($b);
        }
        $couriers = array_values($by);
        usort($couriers, fn ($x, $y) => [$y['problem_orders'], $y['total'], $x['courier_name']] <=> [$x['problem_orders'], $x['total'], $y['courier_name']]);
        $st = [];
        $add = function (string $kind, string $status) use (&$st) { $st[$kind][$status] = ($st[$kind][$status] ?? 0) + 1; };
        foreach ($cohort as $r) {
            $add('courier', ($r['courier_status_raw'] ?? '') !== '' ? $r['courier_status_raw'] : (($r['courier_status'] ?? '') !== '' ? $r['courier_status'] : 'not_reported'));
            $add('pickup', $r['flags']['picked_up'] ? 'verified' : ($r['pickup_status'] === 'picked_up' ? 'unverified' : ($r['flags']['awaiting_pickup'] ? 'awaiting_pickup' : 'not_collected')));
            if ($r['flags']['returning']) {
                $add('return', $r['settled'] ? 'settled' : ($r['received'] ? ($r['return_status'] !== 'none' && $r['return_status'] !== null ? $r['return_status'] : 'received') : ($r['return_status'] ?? 'none')));
            }
        }
        $stages = [];
        foreach ($st as $kind => $m) { foreach ($m as $status => $n) { $stages[] = ['kind' => $kind, 'status' => $status, 'orders' => $n]; } }
        usort($stages, fn ($x, $y) => [$x['kind'], $y['orders'], $x['status']] <=> [$y['kind'], $x['orders'], $y['status']]);
        $reasons = [];
        foreach ($cohort as $r) {
            if (! $r['flags']['returning']) { continue; }
            $n = ($notes[$r['id']] ?? collect())->sortByDesc(fn ($x) => ($x->occurred_at ?? $x->created_at) . $x->id)->first();
            $reason = $n->reason ?? null;
            if (! $reason) { $reason = ($rets[$r['id']] ?? collect())->filter(fn ($x) => in_array($x->reason, self::REASONS, true))->sortByDesc('created_at')->first()->reason ?? 'unclassified'; }
            $reasons[$reason] = ($reasons[$reason] ?? 0) + 1;
        }
        $rs = [];
        foreach ($reasons as $k => $n) { $rs[] = ['reason' => $k, 'orders' => $n]; }
        usort($rs, fn ($x, $y) => [$y['orders'], $x['reason']] <=> [$x['orders'], $y['reason']]);
        return ['summary' => $summary, 'couriers' => $couriers, 'stages' => $stages, 'reasons' => $rs];
    }

    public static function get_purchase_notifications(array $a): mixed
    {
        $s = DB::table('purchase_notification_settings')->first();
        if (! $s || ! $s->enabled) { return ['enabled' => false]; }
        $img = fn ($pid) => DB::table('product_images')->where('product_id', $pid)->orderBy('sort_order')->orderBy('created_at')->value('image_url');
        $real = []; $demo = [];
        if (in_array($s->mode, ['real', 'mixed'], true)) {
            $st = json_decode($s->real_statuses, true) ?: [];
            $orders = DB::table('orders')->where('is_deleted', 0)->where('is_flagged', 0)->whereIn('status', $st)->whereIn('return_status', ['none', ''])
                ->where('created_at', '>', now()->utc()->subDays((int) $s->real_lookback_days)->format('Y-m-d H:i:s.u'))->orderByDesc('created_at')->cursor();
            foreach ($orders as $o) {
                $it = DB::table('order_items')->where('order_id', $o->id)->whereNotNull('product_id')->orderByDesc('total')->first();
                if (! $it) { continue; }
                $p = DB::table('products')->where('id', $it->product_id)->where('is_active', 1)->first();
                if (! $p) { continue; }
                $real[] = ['key' => md5($o->id . $p->id), 'product_name' => $p->name_en, 'slug' => $p->slug, 'image' => $img($p->id), 'buyer' => 'একজন ক্রেতা',
                    'location' => $s->show_location ? self::district($o->customer_address, $o->shipping_zone) : null,
                    'purchased_at' => Dt::json(\Carbon\Carbon::parse($o->created_at, 'UTC')->startOfHour()), 'demo' => false];
                if (count($real) >= 20) { break; }
            }
        }
        if (in_array($s->mode, ['demo', 'mixed'], true)) {
            foreach (DB::table('purchase_notification_entries')->where('is_active', 1)->orderBy('sort_order')->orderBy('created_at')->limit(60)->get() as $e) {
                $p = DB::table('products')->where('id', $e->product_id)->where('is_active', 1)->first();
                if (! $p) { continue; }
                $demo[] = ['key' => $e->id, 'product_name' => $p->name_en, 'slug' => $p->slug, 'image' => $img($p->id), 'buyer' => null, 'location' => null, 'purchased_at' => null, 'demo' => true];
                if (count($demo) >= 30) { break; }
            }
        }
        return ['enabled' => true, 'mode' => $s->mode, 'config' => ['position' => $s->position, 'display' => (int) $s->display_seconds, 'delay' => (int) $s->initial_delay_seconds,
            'interval' => (int) $s->interval_seconds, 'max' => (int) $s->max_per_session, 'pages' => json_decode($s->page_targets, true) ?? []], 'items' => array_merge($real, $demo)];
    }

    private const DISTRICTS = ['Dhaka', 'Chattogram', 'Chittagong', 'Gazipur', 'Narayanganj', 'Cumilla', 'Comilla', 'Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Barisal', 'Rangpur', 'Mymensingh', 'Bogura', 'Bogra', 'Noakhali', 'Feni', "Cox's Bazar", 'Brahmanbaria', 'Narsingdi', 'Tangail', 'Jessore', 'Jashore', 'Dinajpur', 'Pabna', 'Kushtia', 'Faridpur', 'Chandpur', 'Lakshmipur', 'Habiganj', 'Moulvibazar', 'Sunamganj', 'Kishoreganj', 'Jamalpur', 'Sherpur', 'Netrokona', 'Manikganj', 'Munshiganj', 'Madaripur', 'Gopalganj', 'Shariatpur', 'Rajbari', 'Sirajganj', 'Natore', 'Naogaon', 'Chapainawabganj', 'Joypurhat', 'Gaibandha', 'Kurigram', 'Lalmonirhat', 'Nilphamari', 'Thakurgaon', 'Panchagarh', 'Satkhira', 'Bagerhat', 'Jhenaidah', 'Magura', 'Narail', 'Chuadanga', 'Meherpur', 'Patuakhali', 'Bhola', 'Pirojpur', 'Jhalokathi', 'Barguna', 'Bandarban', 'Rangamati', 'Khagrachari'];

    public static function pn_district(array $a): mixed
    {
        return self::district($a['_address'] ?? null, $a['_zone'] ?? null);
    }

    public static function district(?string $address, ?string $zone): ?string
    {
        foreach (self::DISTRICTS as $d) {
            if ($address !== null && preg_match('/(?<![\p{L}\p{N}_])' . preg_quote($d, '/') . '(?![\p{L}\p{N}_])/iu', $address)) { return $d; }
        }
        return $zone === 'inside_dhaka' ? 'Dhaka' : null;
    }
}
