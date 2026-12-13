<?php

namespace App\Functions;

use App\Services\Alerts;

final class LowStockNotification
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->system && ! $c->isStaff()) { return FunctionContext::fail('Admin access required', 401); }
        if (($b['action'] ?? null) === 'setup-cron') {
            $h = (int) ($b['hour'] ?? 9); $m = (int) ($b['minute'] ?? 0); $u = ($h - 6 + 24) % 24;
            return FunctionContext::ok(['success' => true, 'message' => 'Cron configuration ready', 'cron_expression' => "$m $u * * *", 'note' => 'Daily low-stock alert is run by the Laravel scheduler (stock:alert).']);
        }
        return Alerts::lowStock();
    }
}
