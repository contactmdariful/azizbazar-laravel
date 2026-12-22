<?php

namespace App\Console\Commands;

use App\Functions\PushNotifications;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * UddoktaPay here is a checkout-redirect gateway (no stored-card tokenized auto-debit), so
 * "auto-renew" means: a few days before a premium subscription expires, remind the reseller
 * (push notification, falling back to nothing if they never opted in — there is no SMS/email
 * channel wired for this yet) so they can complete a new checkout before the period ends.
 * Expired subscriptions that were never renewed are marked 'expired' so premium features
 * (landing pages, etc.) stop being gated on a stale 'active' row.
 */
class SubscriptionRenewalCheck extends Command
{
    protected $signature = 'subscription:renewal-check';
    protected $description = 'Remind resellers whose premium subscription is about to expire, and expire lapsed ones';

    public function handle(): int
    {
        $remindBefore = now()->addDays(3);
        $due = DB::table('reseller_subscriptions as s')
            ->join('reseller_subscription_plans as p', 'p.id', '=', 's.plan_id')
            ->where('s.status', 'active')
            ->where('s.auto_renew', true)
            ->whereNotNull('s.current_period_end')
            ->where('s.current_period_end', '<=', $remindBefore)
            ->where('s.current_period_end', '>', now())
            ->whereNull('s.renewal_notified_at')
            ->select('s.id', 's.reseller_id', 's.current_period_end', 'p.name as plan_name')
            ->get();

        $reminded = 0;
        foreach ($due as $row) {
            $sent = PushNotifications::sendToSubscriber('reseller', $row->reseller_id, 'সাবস্ক্রিপশন রিনিউ করুন', "আপনার {$row->plan_name} সাবস্ক্রিপশন " . \Illuminate\Support\Carbon::parse($row->current_period_end)->toDateString() . ' তারিখে শেষ হচ্ছে। রিনিউ করতে রিসেলার প্যানেলে যান।', '/reseller?section=subscription');
            DB::table('reseller_subscriptions')->where('id', $row->id)->update(['renewal_notified_at' => now(), 'updated_at' => now()]);
            $reminded += $sent > 0 ? 1 : 0;
        }

        $expired = DB::table('reseller_subscriptions')
            ->where('status', 'active')
            ->whereNotNull('current_period_end')
            ->where('current_period_end', '<=', now())
            ->update(['status' => 'expired', 'updated_at' => now()]);

        $this->info(json_encode(['reminded' => $reminded, 'due' => $due->count(), 'expired' => $expired]));
        return self::SUCCESS;
    }
}
