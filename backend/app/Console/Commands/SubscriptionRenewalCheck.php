<?php

namespace App\Console\Commands;

use App\Functions\ManageSubscriptions;
use App\Functions\PushNotifications;
use App\Services\ResellerNotify;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Daily premium renewal run:
 * - reminds resellers 3 days and 1 day before the period ends (WhatsApp/SMS + push),
 * - on the last day (and through the grace days) renews auto-renew plans from the reseller's
 *   withdrawable profit when there is enough, otherwise reminds them to top up or pay online,
 * - expires periods whose grace days are over (premium features pause; nothing is deleted).
 */
class SubscriptionRenewalCheck extends Command
{
    protected $signature = 'subscription:renewal-check';
    protected $description = 'Remind, auto-renew from balance, and expire reseller premium subscriptions';

    public function handle(): int
    {
        $grace = ManageSubscriptions::graceDays();
        $rows = DB::table('reseller_subscriptions as s')->join('reseller_subscription_plans as p', 'p.id', '=', 's.plan_id')
            ->where('s.status', 'active')->where('p.is_premium', true)->whereNotNull('s.current_period_end')
            ->where('s.current_period_end', '<=', now()->addDays(3))
            ->get(['s.id', 's.reseller_id', 's.plan_id', 's.current_period_end', 's.auto_renew', 's.renewal_stage', 'p.name as plan_name']);
        $out = ['reminded' => 0, 'renewed' => 0, 'expired' => 0];

        foreach ($rows as $row) {
            $left = strtotime($row->current_period_end) - time();
            if ($left <= -$grace * 86400) {
                DB::table('reseller_subscriptions')->where('id', $row->id)->update(['status' => 'expired', 'updated_at' => now()]);
                $this->tell($row->reseller_id, "Aziz Bazar: আপনার {$row->plan_name} প্ল্যানের মেয়াদ শেষ। ল্যান্ডিং পেজ ও নিজের কুরিয়ার বন্ধ হয়েছে, কিছু মুছে যায়নি। আবার চালু করতে Plan & billing থেকে রিনিউ করুন।");
                $out['expired']++;
                continue;
            }
            if ($row->auto_renew && $left <= 86400) {
                $done = DB::transaction(function () use ($row) {
                    $r = DB::table('resellers')->where('id', $row->reseller_id)->lockForUpdate()->first();
                    $plan = DB::table('reseller_subscription_plans')->where('id', $row->plan_id)->first();
                    if (! $r || ! $plan || ! $plan->is_active) { return null; }
                    return ManageSubscriptions::payFromBalance($r, $plan, true);
                });
                if ($done && $done['ok']) {
                    $this->tell($row->reseller_id, "Aziz Bazar: আপনার {$row->plan_name} প্ল্যান ৳" . number_format($done['price'], 0) . " দিয়ে রিনিউ হয়েছে (লাভের ব্যালেন্স থেকে)।");
                    $out['renewed']++;
                    continue;
                }
            }
            $stage = $left <= 86400 ? 1 : 3;
            if ($row->renewal_stage !== null && (int) $row->renewal_stage <= $stage) { continue; }
            $msg = $left <= 0
                ? "Aziz Bazar: আপনার {$row->plan_name} প্ল্যানের মেয়াদ শেষ হয়েছে। {$grace} দিনের মধ্যে রিনিউ না করলে প্রিমিয়াম ফিচার বন্ধ হবে।"
                : "Aziz Bazar: আপনার {$row->plan_name} প্ল্যান " . ($stage === 1 ? '১ দিনের' : '৩ দিনের') . ' মধ্যে শেষ হবে।' . ($row->auto_renew ? ' লাভের ব্যালেন্সে যথেষ্ট টাকা রাখুন অথবা অনলাইনে রিনিউ করুন।' : ' Plan & billing থেকে রিনিউ করুন।');
            $this->tell($row->reseller_id, $msg);
            DB::table('reseller_subscriptions')->where('id', $row->id)->update(['renewal_stage' => $stage, 'renewal_notified_at' => now(), 'updated_at' => now()]);
            $out['reminded']++;
        }

        $this->info(json_encode($out));
        return self::SUCCESS;
    }

    private function tell(string $resellerId, string $text): void
    {
        try { ResellerNotify::send($resellerId, $text); } catch (\Throwable $e) { report($e); }
        try { PushNotifications::sendToSubscriber('reseller', $resellerId, 'Aziz Bazar', $text, '/reseller?section=subscription'); } catch (\Throwable $e) { report($e); }
    }
}
