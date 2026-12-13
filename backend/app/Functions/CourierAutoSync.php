<?php

namespace App\Functions;

use App\Services\Courier\AutoSync;

final class CourierAutoSync
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user && ! $c->system) { return FunctionContext::fail('Unauthorized', 401); }
        if (! $c->system && ! $c->access()->hasPermission('orders.edit')) { return FunctionContext::fail('You do not have permission to sync courier statuses', 403); }
        return FunctionContext::ok(['success' => true] + AutoSync::run(true));
    }
}
