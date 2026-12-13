<?php

namespace App\Functions;

use App\Services\OrderNotifier;

final class OrderStatusNotification
{
    public static function handle(array $b, FunctionContext $c): array
    {
        return OrderNotifier::handle($b, $c->system || $c->isStaff());
    }
}
