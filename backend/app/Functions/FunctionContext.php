<?php

namespace App\Functions;

use App\Gateway\Access;
use App\Models\User;
use Illuminate\Http\Request;

/** What a function handler knows about the caller. $user is null for anonymous callers; $system for internal/cron/webhook calls. */
final class FunctionContext
{
    public function __construct(public readonly Request $request, public readonly ?User $user, public readonly bool $system = false) {}

    public function access(): Access
    {
        return new Access($this->user?->getKey());
    }

    public function isStaff(): bool
    {
        return $this->system || $this->access()->isStaff();
    }

    public static function ok(array $body = [], int $status = 200): array
    {
        return ['status' => $status, 'body' => $body];
    }

    public static function fail(string $msg, int $status = 400, array $extra = []): array
    {
        return ['status' => $status, 'body' => ['error' => $msg] + $extra];
    }
}
