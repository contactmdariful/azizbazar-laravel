import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save } from 'lucide-react';
import { Json } from '@/integrations/supabase/types';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { DEFAULT_COURIER_RATES, parseCourierRates, type CourierRates } from '@/lib/profitLoss';

interface FinanceConfig {
  cod_fee_percent: number;
  estimate_inside_dhaka: number;
  estimate_outside_dhaka: number;
}

const DEFAULTS: FinanceConfig = { cod_fee_percent: 1, estimate_inside_dhaka: 120, estimate_outside_dhaka: 150 };
const SETTING_KEY = 'order_finance_config';

/**
 * Configures the estimates the Orders list's "Money & profit" column falls back to when an order's real
 * courier charge isn't known yet (not shipped/settled), and the COD collection fee percentage — Aziz Bazar
 * doesn't track a real per-order COD charge, so this is always an estimate, clearly labelled as such in the list.
 */
const OrderFinanceSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [config, setConfig] = useState<FinanceConfig>(DEFAULTS);

  const { data: savedConfig, isLoading } = useQuery({
    queryKey: ['admin-order-finance-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();
      if (error) throw error;
      return data?.value as unknown as Partial<FinanceConfig> | null;
    },
  });

  useEffect(() => {
    if (savedConfig) setConfig({ ...DEFAULTS, ...savedConfig });
  }, [savedConfig]);

  const saveMutation = useMutation({
    mutationFn: async (cfg: FinanceConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase.from('site_settings').update({ value: cfg as unknown as Json }).eq('key', SETTING_KEY);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('site_settings').insert({ key: SETTING_KEY, value: cfg as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-order-finance-config'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      toast({ title: 'সেভ হয়েছে' });
    },
    onError: (error: Error) => {
      toast({ title: 'সেভ করা যায়নি', description: error.message, variant: 'destructive' });
    },
  });

  const num = (v: string) => Math.max(0, Number(v) || 0);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>অর্ডার প্রফিট এস্টিমেট</CardTitle>
        <CardDescription>
          Orders তালিকার "Money &amp; profit" কলামে প্রতিটা অর্ডারের আনুমানিক লাভ দেখানো হয়। যে অর্ডারের কুরিয়ার চার্জ
          এখনো নিশ্চিত হয়নি, তার জন্য এখানকার এস্টিমেট ব্যবহার হবে — আসল চার্জ জানা থাকলে সবসময় সেটাই ব্যবহার হয়।
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="cod-fee">COD কালেকশন ফি (%)</Label>
            <Input
              id="cod-fee"
              type="number"
              min={0}
              step="0.1"
              value={config.cod_fee_percent}
              onChange={(e) => setConfig({ ...config, cod_fee_percent: num(e.target.value) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="est-inside">ঢাকার ভিতরে কুরিয়ার এস্টিমেট (৳)</Label>
            <Input
              id="est-inside"
              type="number"
              min={0}
              value={config.estimate_inside_dhaka}
              onChange={(e) => setConfig({ ...config, estimate_inside_dhaka: num(e.target.value) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="est-outside">ঢাকার বাইরে কুরিয়ার এস্টিমেট (৳)</Label>
            <Input
              id="est-outside"
              type="number"
              min={0}
              value={config.estimate_outside_dhaka}
              onChange={(e) => setConfig({ ...config, estimate_outside_dhaka: num(e.target.value) })}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={() => saveMutation.mutate(config)} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            সেভ করুন
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

/** What the courier really charges per parcel: used by Reports → Profit & Loss when an order has no billed charge yet. */
const CourierCostRates = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, save, isLoading } = useAdminSetting<CourierRates>('courier_cost_rates', DEFAULT_COURIER_RATES);
  const [rates, setRates] = useState<CourierRates>(DEFAULT_COURIER_RATES);
  useEffect(() => { if (data) setRates(parseCourierRates(data)); }, [data]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>কুরিয়ারের আসল খরচ (রিপোর্টের জন্য)</CardTitle>
        <CardDescription>
          প্রতি পার্সেলে কুরিয়ার আপনার কাছ থেকে কত নেয়। কুরিয়ারের বিল জানা না থাকলে Reports → Profit &amp; Loss এই হার ধরে হিসাব করে।
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {RATE_FIELDS.map(([key, label]) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={key}>{label}</Label>
              <Input id={key} type="number" min={0} value={rates[key]}
                onChange={(e) => setRates({ ...rates, [key]: Math.max(0, Number(e.target.value) || 0) })} />
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Button
            disabled={isLoading || save.isPending}
            onClick={() => save.mutate(rates, {
              onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['report-pnl'] }); toast({ title: 'সেভ হয়েছে' }); },
              onError: (error: Error) => toast({ title: 'সেভ করা যায়নি', description: error.message, variant: 'destructive' }),
            })}
          >
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            সেভ করুন
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

const RATE_FIELDS: [keyof CourierRates, string][] = [
  ['inside_dhaka_delivery', 'ঢাকার ভিতরে ডেলিভারি খরচ (৳)'],
  ['outside_dhaka_delivery', 'ঢাকার বাইরে ডেলিভারি খরচ (৳)'],
  ['inside_dhaka_return', 'ঢাকার ভিতরে রিটার্ন খরচ (৳)'],
  ['outside_dhaka_return', 'ঢাকার বাইরে রিটার্ন খরচ (৳)'],
];

const FinanceSettings = () => (
  <div className="space-y-6">
    <OrderFinanceSettings />
    <CourierCostRates />
  </div>
);

export default FinanceSettings;
