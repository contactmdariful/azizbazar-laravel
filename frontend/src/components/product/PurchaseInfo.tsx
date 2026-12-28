import { useQuery } from '@tanstack/react-query';
import { Banknote, PackageCheck, RotateCcw, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface PurchaseInfoConfig {
  cash_on_delivery?: boolean;
  check_before_pay?: boolean;
  delivery_days_dhaka?: string;
  delivery_days_outside?: string;
  return_policy?: string;
}

/** The delivery and return promises the owner saved in Settings → Delivery & Guarantee (null until saved). */
export function usePurchaseInfo() {
  return useQuery({
    queryKey: ['storefront-purchase-info'],
    queryFn: async () => {
      const { data } = await supabase.from('site_settings').select('value').eq('key', 'purchase_info').maybeSingle();
      return (data?.value ?? null) as PurchaseInfoConfig | null;
    },
    staleTime: 5 * 60_000,
  });
}

/** Nothing is shown on the product page until the promises are saved. */
export default function PurchaseInfo() {
  const { data } = usePurchaseInfo();
  if (!data) return null;

  const dhaka = data.delivery_days_dhaka?.trim();
  const outside = data.delivery_days_outside?.trim();
  const policy = data.return_policy?.trim();
  const rows = [
    data.cash_on_delivery && { icon: Banknote, text: 'ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দেবেন' },
    data.check_before_pay && { icon: PackageCheck, text: 'ডেলিভারিম্যানের সামনে পণ্য দেখে তারপর টাকা দেবেন' },
    (dhaka || outside) && {
      icon: Truck,
      text: ['ডেলিভারি সময়', [dhaka && `ঢাকায় ${dhaka}`, outside && `ঢাকার বাইরে ${outside}`].filter(Boolean).join(', ')].join(': '),
    },
    policy && { icon: RotateCcw, text: policy },
  ].filter(Boolean) as { icon: typeof Truck; text: string }[];
  if (rows.length === 0) return null;

  return (
    <ul lang="bn" className="space-y-2 rounded-xl border bg-muted/30 p-3 text-sm">
      {rows.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-start gap-2">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="whitespace-pre-line">{text}</span>
        </li>
      ))}
    </ul>
  );
}
