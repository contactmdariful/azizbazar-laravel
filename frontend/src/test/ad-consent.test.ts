import { afterEach, expect, it, vi } from 'vitest';
import { advertisingAllowed, matchingAllowed, NOTICE_VERSION, regionNeedsConsent, resolveAdRegion } from '@/lib/adConsent';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });
it('missing or legacy consent grants no advertising or matching permission', () => {
  expect(advertisingAllowed()).toBe(false); expect(matchingAllowed()).toBe(false);
  localStorage.setItem('meta_pixel_consent', 'granted');
  expect(matchingAllowed()).toBe(false);
});
it('matching requires its own explicit recorded choice', () => {
  localStorage.setItem('aziz_ad_choices', JSON.stringify({ notice_version: NOTICE_VERSION, advertising: true, matching: false }));
  expect(advertisingAllowed()).toBe(true); expect(matchingAllowed()).toBe(false);
  localStorage.setItem('meta_pixel_consent', 'denied');
  expect(advertisingAllowed()).toBe(false);
});
it('consent regions and unknown locations require a banner while Bangladesh does not', () => {
  expect(regionNeedsConsent('DE')).toBe(true); expect(regionNeedsConsent('GB')).toBe(true);
  expect(regionNeedsConsent('XX')).toBe(true); expect(regionNeedsConsent('T1')).toBe(true);
  expect(regionNeedsConsent('BD')).toBe(false);
});
it('rejects a trace returned by a rewrite proxy', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => 'h=other.example\nloc=BD' }));
  expect(await resolveAdRegion()).toBe('XX');
});