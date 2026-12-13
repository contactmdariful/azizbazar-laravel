import { afterEach, expect, it, vi } from 'vitest';
import { advertisingAllowed, matchingAllowed, NOTICE_VERSION } from '@/lib/adConsent';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
afterEach(() => { localStorage.clear(); });
it('no recorded choice grants no advertising or matching permission', () => {
  expect(advertisingAllowed()).toBe(false); expect(matchingAllowed()).toBe(false);
});
it('matching requires its own explicit recorded choice', () => {
  localStorage.setItem('aziz_ad_choices', JSON.stringify({ notice_version: NOTICE_VERSION, advertising: true, matching: false }));
  expect(advertisingAllowed()).toBe(true); expect(matchingAllowed()).toBe(false);
});
it('a legacy-notice-version choice no longer counts', () => {
  localStorage.setItem('aziz_ad_choices', JSON.stringify({ notice_version: 'old', advertising: true, matching: true }));
  expect(advertisingAllowed()).toBe(false); expect(matchingAllowed()).toBe(false);
});
