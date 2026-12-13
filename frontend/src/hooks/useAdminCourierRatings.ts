import { useQueries } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { courierPhoneKey } from '@/lib/courierRating';
import type { CustomerRating } from './useCustomerRating';

let active = 0;
const waiting: Array<() => void> = [];

/**
 * Looks up a courier rating. Lists reuse the server's saved rating (providers charge/limit each
 * lookup, so re-asking for every row burns the account's quota); pass skipCache only for an
 * explicit "refresh" click.
 */
export async function lookupCourierRating(phone: string, skipCache = false, cacheOnly = false): Promise<CustomerRating | null> {
  if (active >= 3) await new Promise<void>(resolve => waiting.push(resolve));
  else active++;
  try {
    const { data, error } = await supabase.functions.invoke('check-courier-history', { body: { phone, skipCache, cacheOnly } });
    if (data?.notChecked) return null;
    if (error || !data?.success) throw new Error(data?.message || error?.message || 'Courier lookup failed');
    return data;
  } finally {
    const next = waiting.shift();
    if (next) next(); else active--;
  }
}

/** cacheOnly: list views show saved ratings only, so opening a page never spends provider quota. */
export function useAdminCourierRatings(phones: string[], { cacheOnly = false } = {}) {
  return useQueries({ queries: phones.map(phone => ({
    queryKey: ['admin-courier-rating', courierPhoneKey(phone), cacheOnly ? 'saved' : 'live'],
    queryFn: () => lookupCourierRating(courierPhoneKey(phone), false, cacheOnly),
    enabled: !!phone,
    staleTime: 30 * 60 * 1000,
    retry: false,
  })) });
}

/** Short badge text for a phone whose rating has no delivery numbers to show. */
export function courierRatingBadgeLabel(data: CustomerRating | undefined, isPending: boolean) {
  if (!data) return isPending ? 'Checking…' : 'Not checked';
  if (data.providerStatus === 'limit_reached') return 'Limit reached';
  if (data.providerStatus === 'auth_failed') return 'Key rejected';
  if (data.providerStatus === 'disabled') return 'Rating off';
  return data.isFallback ? 'Unavailable' : 'No history';
}
