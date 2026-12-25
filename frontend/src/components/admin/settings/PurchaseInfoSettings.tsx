import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save } from 'lucide-react';
import { Json } from '@/integrations/supabase/types';

/**
 * Admin → Settings → Delivery & Guarantee: the delivery/return promises meant to be shown on
 * product pages (e.g. "Cash on delivery", expected delivery days, return policy). Ported from
 * Zabely's "Delivery & Guarantee" settings tab — this pass adds the admin-side config only;
 * wiring it into the storefront product page is deliberately left out here (storefront
 * customer-facing frontend is out of scope for this engagement).
 */
interface PurchaseInfoConfig {
  cash_on_delivery: boolean;
  check_before_pay: boolean;
  delivery_days_dhaka: string;
  delivery_days_outside: string;
  return_policy: string;
}

const DEFAULT_CONFIG: PurchaseInfoConfig = {
  cash_on_delivery: true,
  check_before_pay: true,
  delivery_days_dhaka: '১–২ দিন',
  delivery_days_outside: '২–৩ দিন',
  return_policy: '',
};

const PurchaseInfoSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PurchaseInfoConfig>(DEFAULT_CONFIG);

  const { data: saved, isLoading } = useQuery({
    queryKey: ['admin-purchase-info'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'purchase_info')
        .maybeSingle();
      if (error) throw error;
      return data?.value as unknown as PurchaseInfoConfig | null;
    },
  });

  useEffect(() => {
    if (saved) setForm({ ...DEFAULT_CONFIG, ...saved });
  }, [saved]);

  const set = <K extends keyof PurchaseInfoConfig>(k: K, v: PurchaseInfoConfig[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const saveMutation = useMutation({
    mutationFn: async (cfg: PurchaseInfoConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'purchase_info')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: cfg as unknown as Json })
          .eq('key', 'purchase_info');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'purchase_info', value: cfg as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-purchase-info'] });
      toast({ title: 'Saved' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error saving settings', description: error.message, variant: 'destructive' });
    },
  });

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
        <CardTitle>Delivery & Guarantee</CardTitle>
        <CardDescription>
          The delivery and return promises meant to be shown on product pages. Only write what is true.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 font-bangla">
        {([
          ['cash_on_delivery', 'ক্যাশ অন ডেলিভারি', 'পণ্য হাতে পেয়ে টাকা দেবেন'] as const,
          ['check_before_pay', 'দেখে নিয়ে টাকা', 'ডেলিভারিম্যানের সামনে পণ্য দেখে তারপর টাকা দেবেন'] as const,
        ]).map(([k, label, hint]) => (
          <div key={k} className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <p className="font-medium">{label}</p>
              <p className="text-sm text-muted-foreground">{hint}</p>
            </div>
            <Switch checked={form[k]} onCheckedChange={(v) => set(k, v)} aria-label={label} />
          </div>
        ))}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pi-dhaka">ডেলিভারি সময় — ঢাকার ভিতরে</Label>
            <Input
              id="pi-dhaka"
              value={form.delivery_days_dhaka}
              maxLength={40}
              onChange={(e) => set('delivery_days_dhaka', e.target.value)}
              placeholder="১–২ দিন"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pi-outside">ডেলিভারি সময় — ঢাকার বাইরে</Label>
            <Input
              id="pi-outside"
              value={form.delivery_days_outside}
              maxLength={40}
              onChange={(e) => set('delivery_days_outside', e.target.value)}
              placeholder="২–৩ দিন"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pi-return">ফেরত ও বদলের নিয়ম</Label>
          <Textarea
            id="pi-return"
            rows={3}
            maxLength={400}
            value={form.return_policy}
            onChange={(e) => set('return_policy', e.target.value)}
          />
        </div>
        <p className="text-xs text-muted-foreground font-sans">
          Delivery charges themselves come from Settings → Shipping.
        </p>
        <div className="flex justify-end">
          <Button
            className="gap-2 font-sans"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate({
              ...form,
              delivery_days_dhaka: form.delivery_days_dhaka.trim(),
              delivery_days_outside: form.delivery_days_outside.trim(),
              return_policy: form.return_policy.trim(),
            })}
          >
            {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default PurchaseInfoSettings;
