<?php

namespace App\Http\Controllers;

use App\Functions\FunctionContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\PersonalAccessToken;

/** POST /api/functions/{name} — replaces supabase.functions.invoke(name, {body}). */
class FunctionsController extends Controller
{
    /** name => handler class (static handle(array $body, FunctionContext $c): array{status, body}) */
    public const HANDLERS = [
        'customer-auth' => \App\Functions\CustomerAuth::class,
        'email-service' => \App\Functions\EmailService::class,
        'send-sms' => \App\Functions\SendSms::class,
        'manage-team' => \App\Functions\ManageTeam::class,
        'manage-resellers' => \App\Functions\ManageResellers::class,
    ];

    public function __invoke(Request $request, string $name): JsonResponse
    {
        $cls = self::HANDLERS[$name] ?? null;
        if (! $cls) {
            return response()->json(['error' => 'Function not found'], 404);
        }
        $user = null;
        $t = PersonalAccessToken::findToken((string) $request->bearerToken());
        if ($t && $t->can('access') && (! $t->expires_at || $t->expires_at->isFuture())) { $user = $t->tokenable; }
        \App\Domain\Ctx::begin(new \App\Gateway\Access($user?->getKey()));
        try {
            $r = $cls::handle((array) $request->json()->all(), new FunctionContext($request, $user));
        } catch (\Throwable $e) {
            report($e);
            $r = ['status' => 500, 'body' => ['error' => 'Internal server error', 'details' => config('app.debug') ? $e->getMessage() : null]];
        }
        return response()->json($r['body'], $r['status'], [], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    }
}
