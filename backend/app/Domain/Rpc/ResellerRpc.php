<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\DomainException;
use App\Domain\Hooks;
use App\Domain\Writer;
use Illuminate\Support\Facades\DB;

final class ResellerRpc
{
    private static function fail(string $m): never
    {
        throw new DomainException($m);
    }

    public static function request_reseller_withdrawal(array $a): mixed
    {
        $uid = Ctx::uid();
        $r = $uid ? DB::table('resellers')->where('user_id', $uid)->lockForUpdate()->first() : null;
        if (! $r || $r->status !== 'approved') { self::fail('Only approved resellers can withdraw'); }
        $acc = DB::table('reseller_payout_accounts')->where('id', $a['_account_id'] ?? null)->where('reseller_id', $r->id)->first();
        if (! $acc) { self::fail('Select one of your verified payout accounts'); }
        $min = (float) (DB::table('reseller_settings')->value('min_withdraw_amount') ?? 0);
        $amt = $a['_amount'] ?? null;
        if ($amt === null || $amt <= 0 || $amt < $min) { self::fail('Minimum withdraw amount is ৳' . rtrim(rtrim(number_format($min, 6, '.', ''), '0'), '.')); }
        if ($amt > (float) $r->wallet_balance) { self::fail('Amount is more than your available balance'); }
        if (DB::table('reseller_withdrawals')->where('reseller_id', $r->id)->where('status', 'pending')->exists()) { self::fail('You already have a pending request'); }
        $num = $acc->account_number;
        if ($acc->method === 'bank') {
            $parts = array_filter([$acc->bank_name, $acc->branch_name ?: null, 'A/C ' . $acc->account_number, ($acc->routing_number ?? '') !== '' ? 'Routing ' . $acc->routing_number : null], fn ($x) => $x !== null && $x !== '');
            $num = implode(' | ', $parts);
        }
        $note = trim((string) ($a['_note'] ?? ''));
        $w = Writer::insert('reseller_withdrawals', ['reseller_id' => $r->id, 'amount' => $amt, 'method' => $acc->method === 'bank' ? 'other' : $acc->method,
            'account_number' => mb_substr($num, 0, 300), 'account_name' => $acc->account_name, 'note' => $note === '' ? null : mb_substr($note, 0, 500)]);
        Hooks::adjustReseller($r->id, ['wallet_balance' => -$amt], log: ['type' => 'withdrawal_request', 'withdrawal_id' => $w['id'], 'note' => 'Withdrawal requested']);
        return $w['id'];
    }

    public static function process_reseller_withdrawal(array $a): mixed
    {
        if (! Ctx::access()->isStaff()) { self::fail('Not allowed'); }
        $w = DB::table('reseller_withdrawals')->where('id', $a['_id'])->lockForUpdate()->first();
        if (! $w || $w->status !== 'pending') { self::fail('Request is not pending'); }
        $act = $a['_action'] ?? '';
        if ($act === 'paid') { Hooks::adjustReseller($w->reseller_id, ['total_withdrawn' => (float) $w->amount], log: ['type' => 'withdrawal_paid', 'withdrawal_id' => $w->id, 'note' => trim('Paid ' . ($a['_transaction_ref'] ?? ''))]); }
        elseif ($act === 'rejected') { Hooks::adjustReseller($w->reseller_id, ['wallet_balance' => (float) $w->amount], log: ['type' => 'withdrawal_rejected', 'withdrawal_id' => $w->id, 'note' => $a['_admin_note'] ?? 'Withdrawal rejected']); }
        else { self::fail('Invalid action'); }
        $cl = fn ($v, $n) => trim((string) ($v ?? '')) === '' ? null : mb_substr(trim($v), 0, $n);
        Writer::update('reseller_withdrawals', ['id' => $w->id], ['status' => $act, 'transaction_ref' => $cl($a['_transaction_ref'] ?? null, 120), 'admin_note' => $cl($a['_admin_note'] ?? null, 500),
            'processed_at' => Dt::now(), 'processed_by' => Ctx::uid()]);
        return null;
    }
}
