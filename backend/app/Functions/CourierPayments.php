<?php

namespace App\Functions;

use App\Services\Courier\SteadfastPayments;

/** Accounting → "Sync from Steadfast": read new payouts now. Body: { full?: bool } (Zabely parity). */
final class CourierPayments
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user || ! $c->isStaff()) {
            return FunctionContext::fail('Not allowed', $c->user ? 403 : 401);
        }
        $a = $c->access();
        if (! ($a->isTeamAdmin() || $a->hasPermission('accounting.view'))) {
            return FunctionContext::fail('Not allowed', 403);
        }

        return FunctionContext::ok(SteadfastPayments::sync(! empty($b['full'])));
    }
}
