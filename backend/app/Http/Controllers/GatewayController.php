<?php

namespace App\Http\Controllers;

use App\Gateway\Access;
use App\Gateway\Gateway;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/** POST /api/db  — single entry point used by the frontend data client (replaces supabase-js table calls). */
class GatewayController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = Auth::guard('sanctum')->user();
        $gateway = new Gateway(new Access($user?->getKey()));
        $out = $gateway->run($request->json()->all());
        return response()->json($out, 200, [], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    }
}
