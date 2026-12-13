<?php

namespace App\Domain;

use Carbon\Carbon;

final class Dt
{
    /** Any date input -> UTC 'Y-m-d H:i:s.u' for storage. */
    public static function db(mixed $v): ?string
    {
        if ($v === null || $v === '') {
            return null;
        }
        return Carbon::parse($v)->utc()->format('Y-m-d H:i:s.u');
    }

    public static function now(): string
    {
        return Ctx::now();
    }

    /** to_jsonb() timestamptz format */
    public static function json(mixed $v): ?string
    {
        return $v === null ? null : Carbon::parse($v, 'UTC')->format('Y-m-d\TH:i:s.uP');
    }
}
