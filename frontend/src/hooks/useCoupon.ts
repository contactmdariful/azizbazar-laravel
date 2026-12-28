import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { functionError } from '@/lib/functionError';

export interface AppliedCoupon { coupon_id: string; code: string; discount: number }

/**
 * The coupon a shopper typed at checkout, re-checked whenever the cart total changes.
 * The server works the discount out again when the order is saved.
 */
export function useCoupon(subtotal: number) {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ key: string; applied?: AppliedCoupon; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = code ? `${code}|${subtotal}|${attempt}` : '';

  useEffect(() => {
    if (!key) return;
    let stale = false;
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke('coupons', { body: { action: 'validate', code, subtotal } });
        if (error) throw await functionError(error);
        if (!data?.coupon_id) throw new Error(data?.error || 'কুপন যাচাই করা যায়নি');
        if (!stale) setResult({ key, applied: data as AppliedCoupon });
      } catch (e) {
        if (!stale) setResult({ key, error: (e as Error).message || 'কুপন যাচাই করা যায়নি' });
      }
    })();
    return () => { stale = true; };
  }, [key]);

  const current = result && result.key === key ? result : null;
  return {
    code,
    apply: (typed: string) => { setCode(typed.trim().toUpperCase()); setAttempt((n) => n + 1); },
    remove: () => { setCode(''); setResult(null); },
    applied: current?.applied ?? null,
    discount: current?.applied?.discount ?? 0,
    checking: Boolean(key) && !current,
    error: current?.error ?? null,
  };
}

/** What the order row carries when a coupon is in use. */
export const couponColumns = (applied: AppliedCoupon | null) =>
  applied ? { coupon_id: applied.coupon_id, discount_amount: applied.discount } : {};
