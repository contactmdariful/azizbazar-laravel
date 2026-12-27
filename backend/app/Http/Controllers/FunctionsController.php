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
        'my-profile' => \App\Functions\MyProfile::class,
        'manage-resellers' => \App\Functions\ManageResellers::class,
        'order-status-notification' => \App\Functions\OrderStatusNotification::class,
        'ad-consent' => \App\Functions\AdConsent::class,
        'courier' => \App\Functions\Courier::class,
        'courier-webhook' => \App\Functions\CourierWebhook::class,
        'courier-auto-sync' => \App\Functions\CourierAutoSync::class,
        'uddoktapay' => \App\Functions\Uddoktapay::class,
        'push-notifications' => \App\Functions\PushNotifications::class,
        'manage-subscriptions' => \App\Functions\ManageSubscriptions::class,
        'landing-pages' => \App\Functions\LandingPages::class,
        'landing-ai' => \App\Functions\LandingAi::class,
        'coupons' => \App\Functions\Coupons::class,
        'low-stock-notification' => \App\Functions\LowStockNotification::class,
        'check-courier-history' => \App\Functions\CheckCourierHistory::class,
        'reseller-app' => \App\Functions\ResellerApp::class,
        'reseller-fraud-check' => \App\Functions\ResellerFraudCheck::class,
        'reseller-website-orders' => \App\Functions\ResellerWebsiteOrders::class,
        'order-verification-ai' => \App\Functions\OrderVerificationAi::class,
        'track-order' => \App\Functions\TrackOrder::class,
        'abandoned-checkout' => \App\Functions\AbandonedCheckout::class,
        'meta-capi' => \App\Functions\MetaCapiFn::class,
        'order-lock' => \App\Functions\OrderLock::class,
        'tiktok-events' => \App\Functions\TiktokEvents::class,
        'whatsapp' => \App\Functions\WhatsAppAdmin::class,
        'ad-report' => \App\Functions\AdReport::class,
        'courier-payments' => \App\Functions\CourierPayments::class,
        'courier-statement' => \App\Functions\CourierStatement::class,
        'customer-lookup' => \App\Functions\CustomerLookup::class,
        'meta-pixel-test' => \App\Functions\MetaPixelTest::class,
    ];

    public function __invoke(Request $request, string $name, ?string $action = null): JsonResponse
    {
        $cls = self::HANDLERS[$name] ?? null;
        if (! $cls) {
            return response()->json(['error' => 'Function not found'], 404);
        }
        $request->attributes->set('fn_action', $action ?? '');
        $user = null;
        $t = PersonalAccessToken::findToken((string) $request->bearerToken());
        if ($t && $t->can('access') && (! $t->expires_at || $t->expires_at->isFuture())) { $user = $t->tokenable; }
        \App\Domain\Ctx::begin(new \App\Gateway\Access($user?->getKey()));
        try {
            $r = $cls::handle($request->isMethod("GET") ? [] : (array) $request->json()->all(), new FunctionContext($request, $user));
        } catch (\Throwable $e) {
            report($e);
            $r = ['status' => 500, 'body' => ['error' => 'Internal server error', 'details' => config('app.debug') ? $e->getMessage() : null]];
        }
        $resp = response()->json($r['body'], $r['status'], [], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
        // Opt-in: a handler may return a 'cookies' key (e.g. LandingPages' A/B-test visitor id) —
        // every other handler's return shape is untouched, so this is a no-op for them.
        foreach (($r['cookies'] ?? []) as $ck) {
            $resp->cookie($ck['name'], $ck['value'], $ck['minutes'] ?? 0, '/', null, true, true, false, 'Lax');
        }
        return $resp;
    }
}
