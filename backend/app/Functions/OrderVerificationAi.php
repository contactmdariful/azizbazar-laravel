<?php

namespace App\Functions;

use App\Services\Courier\CourierStatus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Port of order-verification-ai. The old one used Lovable's AI gateway (LOVABLE_API_KEY). Here any OpenAI-compatible
 * endpoint works: set AI_API_KEY (and optionally AI_BASE_URL, AI_MODEL) in .env. Without a key it answers "AI is not configured".
 */
final class OrderVerificationAi
{
    private const INSTRUCTIONS = "You help staff of a Bangladeshi cash-on-delivery online shop decide whether to CONFIRM or HOLD a new order.\nUse only the facts provided. Do not invent facts. Consider: customer's past order outcomes (returns/cancellations), incomplete or vague address, phone validity, unusual quantities or totals, contradictions in notes, and what staff wrote after talking to the customer.\nReply in plain English, short, using this exact layout:\nRecommendation: CONFIRM | HOLD | CALL FIRST\nRisk: Low | Medium | High\nConcerns:\n- ...\nWhat to check:\n- ...\nIf there are no real concerns, say so. Keep under 120 words.";

    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
        if (! $c->access()->hasPermission('orders.view')) { return FunctionContext::fail('You do not have permission to review orders', 403); }
        $id = $b['orderId'] ?? null;
        if (! is_string($id)) { return FunctionContext::fail('orderId required'); }
        $notes = is_string($b['staffNotes'] ?? null) ? mb_substr($b['staffNotes'], 0, 2000) : '';
        $o = DB::table('orders')->where('id', $id)->first();
        if (! $o) { return FunctionContext::fail('Order not found', 404); }
        $items = DB::table('order_items')->where('order_id', $id)->get(['product_name', 'quantity', 'product_price', 'size', 'color']);
        $hist = DB::table('orders')->where('customer_phone', $o->customer_phone)->where('id', '!=', $id)->orderByDesc('created_at')->limit(20)->get(['status']);
        $counts = $hist->countBy('status')->all();
        $prev = ['total' => $hist->count(), 'by_status' => (object) $counts];
        $facts = ['order' => ['number' => $o->order_number, 'customer' => $o->customer_name, 'phone' => $o->customer_phone, 'address' => $o->customer_address, 'zone' => $o->shipping_zone, 'total' => $o->total,
            'customer_note' => CourierStatus::customerNote($o->notes), 'internal_note' => $o->admin_notes, 'risk_score' => $o->risk_score, 'flagged' => (bool) $o->is_flagged, 'placed_at' => $o->created_at],
            'items' => $items, 'previous_orders_same_phone' => $prev, 'staff_notes_from_this_review' => $notes ?: null];
        $key = env('AI_API_KEY');
        if (! $key) { return FunctionContext::fail('AI is not configured', 500); }
        $res = Http::withToken($key)->timeout(60)->post(rtrim(env('AI_BASE_URL', 'https://api.openai.com/v1'), '/') . '/chat/completions', [
            'model' => env('AI_MODEL', 'gpt-4o-mini'), 'messages' => [['role' => 'system', 'content' => self::INSTRUCTIONS], ['role' => 'user', 'content' => json_encode($facts, JSON_UNESCAPED_UNICODE)]]]);
        $text = trim((string) $res->json('choices.0.message.content'));
        if (! $res->successful() || $text === '') {
            $st = $res->status();
            return ['status' => in_array($st, [402, 403, 429], true) ? $st : 502, 'body' => ['error' => $st === 429 ? 'AI is busy right now. Please try again in a minute.' : ($res->json('error.message') ?: 'AI could not produce a summary')]];
        }
        return FunctionContext::ok(['summary' => $text, 'history' => $prev]);
    }
}
