<?php

namespace App\Functions;

use App\Services\WhatsApp\WhatsApp;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Admin → Settings → WhatsApp and the "Send on WhatsApp" button on an order (Zabely parity).
 *   POST {action: overview|save|connect|disconnect|test}            admins
 *   POST {action: ready} / {action: send_order, order_id, text, kind?, phone?}   any staff
 */
final class WhatsAppAdmin
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user || ! $c->isStaff()) {
            return FunctionContext::fail('Admin access required', 401);
        }
        try {
            $action = (string) ($b['action'] ?? '');
            $by = (string) $c->user->id;
            if ($action === 'send_order') {
                return self::sendOrder($b, $by);
            }
            if ($action === 'ready') {
                return FunctionContext::ok(['ready' => WhatsApp::config()['enabled'] && WhatsApp::status()['state'] === 'connected']);
            }
            if (! $c->access()->isTeamAdmin()) {
                return FunctionContext::fail('Only an admin can do this', 403);
            }
            return match ($action) {
                'overview' => FunctionContext::ok(self::overview()),
                'save' => FunctionContext::ok(['config' => WhatsApp::saveConfig(is_array($b['config'] ?? null) ? $b['config'] : [])]),
                'connect' => self::connect(),
                'disconnect' => self::disconnect(),
                'test' => self::test($b, $by),
                default => FunctionContext::fail('Invalid action', 400),
            };
        } catch (\InvalidArgumentException $e) {
            return FunctionContext::fail($e->getMessage(), 400);
        } catch (\Throwable $e) {
            Log::error('WHATSAPP_ADMIN_E01', ['m' => $e->getMessage()]);
            return FunctionContext::fail('Something went wrong', 500);
        }
    }

    private static function overview(): array
    {
        $status = WhatsApp::status();
        $since = now('Asia/Dhaka')->startOfDay()->utc();
        $recent = DB::table('whatsapp_messages')->orderByDesc('created_at')->limit(50)
            ->get(['id', 'kind', 'order_id', 'phone', 'body', 'status', 'attempts', 'last_error', 'sent_at', 'created_at']);
        $numbers = DB::table('orders')->whereIn('id', $recent->pluck('order_id')->filter()->unique()->values())->pluck('order_number', 'id');

        return [
            'config' => WhatsApp::config(),
            'status' => ['running' => $status['running'], 'state' => $status['state'], 'qr' => $status['qr'], 'phone' => $status['phone']],
            'server' => ['node' => $status['running'] || WhatsApp::nodeBinary() !== null, 'bundle' => $status['running'] || WhatsApp::buildId() !== 'missing'],
            'counts' => [
                'sent_today' => WhatsApp::sentToday(),
                'queued' => DB::table('whatsapp_messages')->where('status', 'queued')->count(),
                'failed_today' => DB::table('whatsapp_messages')->whereIn('status', ['failed', 'no_whatsapp'])->where('created_at', '>=', $since)->count(),
            ],
            'admin_phones_used' => WhatsApp::adminPhones(),
            'messages' => $recent->map(fn ($m) => (array) $m + ['order_number' => $m->order_id ? ($numbers[$m->order_id] ?? null) : null])->all(),
        ];
    }

    private static function connect(): array
    {
        if (! WhatsApp::config()['enabled']) {
            return FunctionContext::fail('Switch WhatsApp on and save first', 400);
        }
        // Normally the scheduler keeps the connector running; start it here too, so linking works before the cron job is set up.
        try { WhatsApp::watch(); } catch (\Throwable $e) { return FunctionContext::fail($e->getMessage(), 500); }
        WhatsApp::requestPairing();
        return FunctionContext::ok(['success' => true, 'status' => WhatsApp::status()]);
    }

    private static function disconnect(): array
    {
        WhatsApp::unlink();
        return FunctionContext::ok(['success' => true]);
    }

    private static function test(array $b, string $by): array
    {
        $phone = (string) ($b['phone'] ?? '');
        if (! WhatsApp::normalize($phone)) {
            return FunctionContext::fail('Enter a valid Bangladesh mobile number', 400);
        }
        $r = WhatsApp::sendLogged('test', $phone, "✅ Aziz Bazar WhatsApp test message.\nএই মেসেজটি পেলে WhatsApp সংযোগ ঠিকভাবে কাজ করছে।", null, $by);
        return $r === 'sent' ? FunctionContext::ok(['result' => $r, 'success' => true]) : FunctionContext::fail('Not sent', 502, ['result' => $r, 'success' => false]);
    }

    /** One order's message (invoice / notice) to its customer, sent now. The text comes from the Orders screen. */
    private static function sendOrder(array $b, string $by): array
    {
        $id = (string) ($b['order_id'] ?? '');
        $text = trim(str_replace("\r\n", "\n", (string) ($b['text'] ?? '')));
        if ($text === '' || mb_strlen($text) > 4000) {
            return FunctionContext::fail('Message is empty or too long', 400);
        }
        $order = DB::table('orders')->where('id', $id)->where('is_deleted', 0)->first(['id', 'customer_phone']);
        if (! $order) {
            return FunctionContext::fail('Order not found', 404);
        }
        if (! WhatsApp::config()['enabled']) {
            return FunctionContext::fail('WhatsApp sending is switched off (Settings → WhatsApp)', 400, ['result' => 'off']);
        }
        $phone = is_string($b['phone'] ?? null) && WhatsApp::normalize($b['phone']) ? $b['phone'] : (string) $order->customer_phone;
        $kind = in_array($b['kind'] ?? null, ['invoice', 'notice'], true) ? 'manual_' . $b['kind'] : 'manual_notice';
        $r = WhatsApp::sendLogged($kind, $phone, $text, $order->id, $by);
        $messages = ['not_on_whatsapp' => 'This number does not use WhatsApp', 'not_connected' => 'WhatsApp is not connected (Settings → WhatsApp)',
            'daily_limit' => "Today's WhatsApp limit is reached", 'send_failed' => 'WhatsApp did not accept the message. Try again.'];
        return $r === 'sent' ? FunctionContext::ok(['result' => $r, 'success' => true])
            : FunctionContext::fail($messages[$r] ?? 'Not sent', 502, ['result' => $r, 'success' => false]);
    }
}
