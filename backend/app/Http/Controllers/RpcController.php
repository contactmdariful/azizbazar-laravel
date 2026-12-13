<?php

namespace App\Http\Controllers;

use App\Domain\Rpc\Rpc;
use App\Gateway\Access;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/** POST /api/rpc — replaces supabase.rpc(name, args). */
class RpcController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = Auth::guard('sanctum')->user();
        $r = Rpc::call((string) $request->input('fn'), (array) $request->input('args', []), new Access($user?->getKey()));
        return response()->json($r['body'], $r['status'], [], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    }
}
