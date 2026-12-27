<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Services\ResellerNotify;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Reseller support tickets. Resellers open them from their dashboard ("সমস্যা জানান") and see only their own
 * tickets and the replies; staff see every ticket, reply, add internal notes (never shown to the reseller),
 * set priority / owner and mark them resolved.
 */
final class ResellerSupportRpc
{
    public const CATEGORIES = ['payment', 'order', 'courier', 'account', 'subscription', 'other'];

    private static function fail(string $m): never
    {
        throw new DomainException($m);
    }

    private static function me(): object
    {
        $uid = Ctx::uid();
        $r = $uid ? DB::table('resellers')->where('user_id', $uid)->first() : null;
        if (! $r) { self::fail('Reseller account not found'); }
        return $r;
    }

    private static function staff(): void
    {
        if (! Ctx::access()->isStaff()) { self::fail('Not allowed'); }
    }

    private static function text(mixed $v, int $max, string $what): string
    {
        $t = trim((string) $v);
        if ($t === '') { self::fail("Write the $what"); }
        return mb_substr($t, 0, $max);
    }

    private static function message(string $ticketId, string $type, string $body, bool $internal = false): void
    {
        $uid = Ctx::uid();
        DB::table('reseller_ticket_messages')->insert(['id' => (string) Str::uuid(), 'ticket_id' => $ticketId, 'author_type' => $type, 'author_id' => $uid,
            'author_name' => $uid ? Ctx::actorName() : null, 'body' => $body, 'is_internal' => $internal, 'created_at' => Ctx::now()]);
    }

    private static function shape(object $t, bool $staff): array
    {
        $msgs = DB::table('reseller_ticket_messages')->where('ticket_id', $t->id)->when(! $staff, fn ($q) => $q->where('is_internal', false))
            ->orderBy('created_at')->get(['id', 'author_type', 'author_name', 'body', 'is_internal', 'created_at'])
            ->map(fn ($m) => array_merge((array) $m, ['is_internal' => (bool) $m->is_internal]))->all();
        $row = (array) $t;
        unset($row['assigned_to']);
        return array_merge($row, ['messages' => $msgs, 'needs_reply' => (bool) $t->needs_reply], $staff ? ['assigned_to' => $t->assigned_to] : []);
    }

    // ---------------------------------------------------------------- reseller side

    public static function reseller_ticket_create(array $a): mixed
    {
        $r = self::me();
        $subject = self::text($a['_subject'] ?? '', 200, 'subject');
        $body = self::text($a['_body'] ?? '', 4000, 'problem');
        $cat = in_array($a['_category'] ?? '', self::CATEGORIES, true) ? $a['_category'] : 'other';
        if (DB::table('reseller_tickets')->where('reseller_id', $r->id)->where('created_at', '>=', now()->utc()->subHour()->format('Y-m-d H:i:s'))->count() >= 5) {
            self::fail('Too many tickets in an hour. Please add to an open ticket instead.');
        }
        $order = trim((string) ($a['_order_number'] ?? ''));
        if ($order !== '' && ! DB::table('orders')->where('order_number', $order)->where('reseller_id', $r->id)->exists()) { self::fail("Order $order is not one of your orders"); }
        $wd = $cat === 'payment' ? DB::table('reseller_withdrawals')->where('reseller_id', $r->id)->where('status', 'pending')->value('id') : null;
        $id = (string) Str::uuid();
        $now = Ctx::now();
        for ($try = 0; ; $try++) {
            try {
                DB::transaction(function () use ($id, $r, $subject, $cat, $order, $wd, $now, $body) {
                    $num = (int) DB::table('reseller_tickets')->lockForUpdate()->max('number') + 1;
                    DB::table('reseller_tickets')->insert(['id' => $id, 'number' => max(101, $num), 'reseller_id' => $r->id, 'subject' => $subject, 'category' => $cat,
                        'priority' => $cat === 'payment' ? 'urgent' : 'normal', 'status' => 'open', 'withdrawal_id' => $wd, 'order_number' => $order ?: null,
                        'needs_reply' => true, 'last_message_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
                    self::message($id, 'reseller', $body);
                });
                break;
            } catch (\Illuminate\Database\UniqueConstraintViolationException $e) {
                if ($try >= 2) { throw $e; }
            }
        }
        return ['id' => $id, 'number' => DB::table('reseller_tickets')->where('id', $id)->value('number')];
    }

    public static function reseller_tickets_mine(array $a): mixed
    {
        $r = self::me();
        return DB::table('reseller_tickets')->where('reseller_id', $r->id)->orderByDesc('last_message_at')->limit(100)
            ->get(['id', 'number', 'subject', 'category', 'status', 'needs_reply', 'last_message_at', 'created_at'])
            ->map(fn ($t) => array_merge((array) $t, ['needs_reply' => (bool) $t->needs_reply]))->all();
    }

    public static function reseller_ticket_get(array $a): mixed
    {
        $r = self::me();
        $t = DB::table('reseller_tickets')->where('id', (string) ($a['_id'] ?? ''))->where('reseller_id', $r->id)->first();
        if (! $t) { self::fail('Ticket not found'); }
        return self::shape($t, false);
    }

    public static function reseller_ticket_reply(array $a): mixed
    {
        $r = self::me();
        $t = DB::table('reseller_tickets')->where('id', (string) ($a['_id'] ?? ''))->where('reseller_id', $r->id)->first();
        if (! $t) { self::fail('Ticket not found'); }
        $body = self::text($a['_body'] ?? '', 4000, 'message');
        self::message($t->id, 'reseller', $body);
        DB::table('reseller_tickets')->where('id', $t->id)->update(['status' => 'open', 'needs_reply' => true, 'resolved_at' => null, 'last_message_at' => Ctx::now(), 'updated_at' => Ctx::now()]);
        return self::shape(DB::table('reseller_tickets')->where('id', $t->id)->first(), false);
    }

    // ---------------------------------------------------------------- staff side

    public static function admin_tickets_list(array $a): mixed
    {
        self::staff();
        $q = DB::table('reseller_tickets as t')->join('resellers as r', 'r.id', '=', 't.reseller_id');
        $st = (string) ($a['_status'] ?? 'open');
        if ($st === 'open') { $q->where('t.status', '!=', 'resolved'); }
        elseif ($st === 'needs_reply') { $q->where('t.status', '!=', 'resolved')->where('t.needs_reply', true); }
        elseif ($st === 'resolved') { $q->where('t.status', 'resolved'); }
        if (in_array($a['_category'] ?? '', self::CATEGORIES, true)) { $q->where('t.category', $a['_category']); }
        if (! empty($a['_reseller_id'])) { $q->where('t.reseller_id', (string) $a['_reseller_id']); }
        $s = trim((string) ($a['_search'] ?? ''));
        if ($s !== '') {
            $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $s) . '%';
            $q->where(fn ($w) => $w->where('t.subject', 'like', $like)->orWhere('r.business_name', 'like', $like)->orWhere('r.phone', 'like', $like)
                ->orWhere('t.number', ltrim($s, '#Tt-')));
        }
        $rows = $q->orderByDesc('t.needs_reply')->orderByDesc('t.last_message_at')->limit(300)
            ->get(['t.id', 't.number', 't.subject', 't.category', 't.priority', 't.status', 't.needs_reply', 't.last_message_at', 't.created_at', 't.assigned_to',
                'r.id as reseller_id', 'r.business_name', 'r.full_name']);
        $replied = DB::table('reseller_tickets')->whereNotNull('first_reply_at')->where('created_at', '>=', now()->utc()->subDays(30)->format('Y-m-d H:i:s'))->get(['created_at', 'first_reply_at']);
        $avg = $replied->count() ? (int) round($replied->avg(fn ($t) => strtotime($t->first_reply_at . ' UTC') - strtotime($t->created_at . ' UTC')) / 60) : null;
        return [
            'counts' => ['open' => DB::table('reseller_tickets')->where('status', '!=', 'resolved')->count(),
                'needs_reply' => DB::table('reseller_tickets')->where('status', '!=', 'resolved')->where('needs_reply', true)->count()],
            'avg_first_reply_minutes' => $avg,
            'tickets' => $rows->map(fn ($t) => array_merge((array) $t, ['needs_reply' => (bool) $t->needs_reply]))->all(),
        ];
    }

    public static function admin_ticket_get(array $a): mixed
    {
        self::staff();
        $t = DB::table('reseller_tickets')->where('id', (string) ($a['_id'] ?? ''))->first();
        if (! $t) { self::fail('Ticket not found'); }
        $r = DB::table('resellers')->where('id', $t->reseller_id)->first(['id', 'business_name', 'full_name', 'phone', 'wallet_balance', 'status']);
        $wd = DB::table('reseller_withdrawals')->where('reseller_id', $t->reseller_id)->where('status', 'pending')->first(['id', 'amount', 'method', 'created_at']);
        $past = DB::table('reseller_tickets')->where('reseller_id', $t->reseller_id)->where('id', '!=', $t->id)->orderByDesc('created_at')->limit(5)->get(['id', 'number', 'subject', 'status']);
        return array_merge(self::shape($t, true), ['reseller' => $r, 'pending_withdrawal' => $wd, 'past_tickets' => $past->all()]);
    }

    public static function admin_ticket_reply(array $a): mixed
    {
        self::staff();
        $t = DB::table('reseller_tickets')->where('id', (string) ($a['_id'] ?? ''))->first();
        if (! $t) { self::fail('Ticket not found'); }
        $internal = ($a['_internal'] ?? false) === true;
        $body = self::text($a['_body'] ?? '', 4000, $internal ? 'note' : 'reply');
        self::message($t->id, 'admin', $body, $internal);
        $now = Ctx::now();
        if (! $internal) {
            DB::table('reseller_tickets')->where('id', $t->id)->update(['needs_reply' => false, 'status' => $t->status === 'resolved' ? 'resolved' : 'waiting',
                'first_reply_at' => $t->first_reply_at ?? $now, 'last_message_at' => $now, 'updated_at' => $now, 'assigned_to' => $t->assigned_to ?? Ctx::uid()]);
            if (($a['_notify'] ?? true) !== false) {
                ResellerNotify::send($t->reseller_id, "Aziz Bazar সাপোর্ট (#T-{$t->number}): " . mb_substr($body, 0, 600));
            }
        }
        return self::admin_ticket_get(['_id' => $t->id]);
    }

    public static function admin_ticket_update(array $a): mixed
    {
        self::staff();
        $t = DB::table('reseller_tickets')->where('id', (string) ($a['_id'] ?? ''))->first();
        if (! $t) { self::fail('Ticket not found'); }
        $u = ['updated_at' => Ctx::now()];
        if (isset($a['_status'])) {
            if (! in_array($a['_status'], ['open', 'waiting', 'resolved'], true)) { self::fail('Invalid status'); }
            $u['status'] = $a['_status'];
            $u['resolved_at'] = $a['_status'] === 'resolved' ? Ctx::now() : null;
            if ($a['_status'] === 'resolved') { $u['needs_reply'] = false; }
        }
        if (isset($a['_priority'])) {
            if (! in_array($a['_priority'], ['normal', 'urgent'], true)) { self::fail('Invalid priority'); }
            $u['priority'] = $a['_priority'];
        }
        if (array_key_exists('_assigned_to', $a)) {
            $who = $a['_assigned_to'];
            if ($who !== null && ! (is_string($who) && DB::table('user_roles')->where('user_id', $who)->exists())) { self::fail('Choose a team member'); }
            $u['assigned_to'] = $who;
        }
        DB::table('reseller_tickets')->where('id', $t->id)->update($u);
        if (($u['status'] ?? null) === 'resolved' && $t->status !== 'resolved') {
            ResellerAdminRpc::log($t->reseller_id, 'ticket_resolved', "#T-{$t->number} {$t->subject}");
        }
        return self::admin_ticket_get(['_id' => $t->id]);
    }
}
