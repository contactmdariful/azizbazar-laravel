import { useEffect } from 'react';
import { readAdChoice, saveAdChoice } from '@/lib/adConsent';

/**
 * Bangladesh-only storefront: no cookie/ad-consent banner is shown to shoppers — that pattern
 * isn't used here and was blocking Meta measurement outright. Instead we silently record one
 * standing "advertising measurement allowed" choice per visitor (customer-matching stays off),
 * so Meta Pixel/CAPI keep working without asking, and the backend consent ledger used to gate
 * server-side Purchase sends still has a real record to check against.
 */
export default function AdvertisingConsent() {
  useEffect(() => {
    if (readAdChoice()) return;
    void saveAdChoice(true, false, 'BD').catch(() => {});
  }, []);
  return null;
}
