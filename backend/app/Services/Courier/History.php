<?php

namespace App\Services\Courier;

/** Used by abandoned-checkout: the rating the old code got by calling check-courier-history over HTTP. */
final class History
{
    public static function lookup(string $phone): ?array
    {
        $l = Rating::lookup($phone);
        if ($l['ok']) { return ['success' => true, 'rating' => $l['data']['rating'], 'source' => $l['data']['source']]; }
        return null;
    }
}
