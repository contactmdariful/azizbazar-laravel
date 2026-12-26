import { advertisingAllowed } from '@/lib/adConsent';

/**
 * Tracking consent for Aziz Bazar: one choice (the shop's advertising/measurement notice, lib/adConsent).
 * Zabely asks for Analytics and Advertising separately; here both follow that one choice.
 */
export async function canTrack(_kind: 'analytics' | 'advertising'): Promise<boolean> {
  return advertisingAllowed();
}

/** Runs `fn` whenever the visitor changes the choice. Returns an unsubscribe function. */
export function onConsentChange(fn: () => void): () => void {
  window.addEventListener('ad-consent-change', fn);
  return () => window.removeEventListener('ad-consent-change', fn);
}
