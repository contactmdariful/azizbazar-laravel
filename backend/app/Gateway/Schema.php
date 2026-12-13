<?php

namespace App\Gateway;

/** Static schema knowledge (column kinds, keys, relations) built from the migrations: database/schema_meta.json */
final class Schema
{
    private static ?array $meta = null;

    public static function all(): array
    {
        return self::$meta ??= json_decode(file_get_contents(database_path('schema_meta.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    public static function table(string $t): ?array
    {
        return self::all()[$t] ?? null;
    }

    public static function kind(string $t, string $col): ?string
    {
        return self::all()[$t]['columns'][$col] ?? null;
    }

    public static function reset(): void
    {
        self::$meta = null;
    }
}
