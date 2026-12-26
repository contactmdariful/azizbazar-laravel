import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type Plan = { id: string; slug: string; name: string; price: string | number; billing_period_days: number; landing_page_limit: number | null; is_premium: boolean | number };
type Subscription = { id: string; plan_id: string; status: string; current_period_end: string | null; auto_renew: boolean | number; price: string | number | null } | null;

const ResellerSubscription = () => {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [verifying, setVerifying] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);

  const { data: plans = [] } = useQuery<Plan[]>({
    queryKey: ['subscription-plans'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).functions.invoke('manage-subscriptions', { body: { action: 'plans' } });
      if (error) throw error;
      return data?.plans || [];
    },
  });

  const { data: mine, refetch } = useQuery<{ subscription: Subscription; plan: Plan | null }>({
    queryKey: ['my-subscription'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).functions.invoke('manage-subscriptions', { body: { action: 'my_subscription' } });
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    const invoiceId = params.get('invoice_id');
    if (!invoiceId || verifying || params.get('section') !== 'subscription') return;
    setVerifying(true);
    (async () => {
      try {
        const { data, error } = await (supabase as any).functions.invoke('uddoktapay', { body: { action: 'verify', invoice_id: invoiceId } });
        if (error) throw error;
        if (data?.success) {
          toast.success('সাবস্ক্রিপশন সক্রিয় হয়েছে।');
          qc.invalidateQueries({ queryKey: ['my-subscription'] });
        } else {
          toast.error(data?.message || 'পেমেন্ট এখনও নিশ্চিত হয়নি।');
        }
      } catch (e: any) {
        toast.error(e.message || 'পেমেন্ট যাচাই করা যায়নি');
      } finally {
        setVerifying(false);
        const next = new URLSearchParams(params);
        next.delete('invoice_id');
        setParams(next, { replace: true });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subscribeFree = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).functions.invoke('manage-subscriptions', { body: { action: 'subscribe_free' } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || 'Failed');
      return data;
    },
    onSuccess: () => { toast.success('ফ্রি প্ল্যানে স্থানান্তর হয়েছে।'); refetch(); },
    onError: (e: any) => toast.error(e.message),
  });

  const subscribePremium = useMutation({
    mutationFn: async (planId: string) => {
      const redirect_url = `${window.location.origin}/reseller?section=subscription`;
      const { data, error } = await (supabase as any).functions.invoke('uddoktapay', {
        body: { action: 'subscription_checkout_create', plan_id: planId, redirect_url, cancel_url: redirect_url },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || 'Failed to start payment');
      return data;
    },
    onMutate: (planId: string) => setBusyPlanId(planId),
    onSuccess: (data) => { window.location.href = data.payment_url; },
    onError: (e: any) => { toast.error(e.message); setBusyPlanId(null); },
  });

  const autoRenew = useMutation({
    mutationFn: async (on: boolean) => {
      const { data, error } = await (supabase as any).functions.invoke('manage-subscriptions', { body: { action: on ? 'resume_auto_renew' : 'cancel_auto_renew' } });
      if (error) throw error;
      return data;
    },
    onSuccess: () => { toast.success('আপডেট হয়েছে।'); refetch(); },
    onError: (e: any) => toast.error(e.message),
  });

  const currentPlanId = mine?.plan?.id;
  const sub = mine?.subscription;

  return (
    <div className="space-y-4">
      {sub && mine?.plan && (
        <Card>
          <CardHeader><CardTitle className="text-base">বর্তমান প্ল্যান</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-semibold">{mine.plan.name}</p>
              <Badge variant={sub.status === 'active' ? 'default' : 'secondary'} className="capitalize">{sub.status}</Badge>
            </div>
            {(() => {
              // Your own locked-in price -- grandfathered from whenever you first subscribed to
              // this plan, so it can read lower than the live price shown on the plan card below
              // if admin has since raised it. That's expected: a price increase only applies to
              // new subscribers, never to you while you keep renewing this same plan.
              const lockedPrice = sub.price !== null && sub.price !== undefined ? Number(sub.price) : Number(mine.plan.price);
              const livePrice = Number(mine.plan.price);
              return Number(mine.plan.billing_period_days) > 0 ? (
                <p className="text-sm">
                  আপনার মূল্য: <span className="font-semibold tabular-nums">৳{lockedPrice.toFixed(0)}</span> / {mine.plan.billing_period_days} দিন
                  {lockedPrice < livePrice && <span className="text-muted-foreground"> (বর্তমান তালিকা মূল্য ৳{livePrice.toFixed(0)} হলেও আপনার জন্য লক করা আছে)</span>}
                </p>
              ) : null;
            })()}
            {sub.current_period_end && <p className="text-sm text-muted-foreground">মেয়াদ শেষ: {new Date(sub.current_period_end).toLocaleDateString()}</p>}
            {Boolean(mine.plan.is_premium) && sub.current_period_end && (
              <Button size="sm" variant="outline" disabled={autoRenew.isPending} onClick={() => autoRenew.mutate(!sub.auto_renew)}>
                {autoRenew.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {sub.auto_renew ? 'অটো-রিনিউ বন্ধ করুন' : 'অটো-রিনিউ চালু করুন'}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const isCurrent = currentPlanId === p.id && sub?.status === 'active';
          const isPremium = Boolean(p.is_premium);
          return (
            <Card key={p.id} className={cn('flex flex-col', isPremium && 'border-primary')}>
              <CardHeader>
                <CardTitle className="text-base">{p.name}</CardTitle>
                <p className="text-2xl font-bold tabular-nums">৳{Number(p.price).toFixed(0)}{p.billing_period_days > 0 && <span className="text-sm font-normal text-muted-foreground"> / {p.billing_period_days} দিন</span>}</p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-3">
                <ul className="space-y-1 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> ল্যান্ডিং পেজ: {p.landing_page_limit === null ? 'আনলিমিটেড' : p.landing_page_limit}</li>
                  {isPremium && <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> নিজস্ব কুরিয়ার দিয়ে ডেলিভারি</li>}
                  {isPremium && <li className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> API দিয়ে প্রোডাক্ট সিঙ্ক</li>}
                </ul>
                <Button disabled={isCurrent || subscribeFree.isPending || busyPlanId === p.id} onClick={() => (p.slug === 'free' ? subscribeFree.mutate() : subscribePremium.mutate(p.id))}>
                  {(busyPlanId === p.id || (p.slug === 'free' && subscribeFree.isPending)) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {isCurrent ? 'বর্তমান প্ল্যান' : p.slug === 'free' ? 'ফ্রি প্ল্যান নিন' : 'সাবস্ক্রাইব করুন'}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
};

export default ResellerSubscription;
