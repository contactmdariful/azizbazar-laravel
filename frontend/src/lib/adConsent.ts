import { supabase } from '@/integrations/supabase/client';
export const NOTICE_VERSION = '2026-11-01-meta-v1';
export const AD_NOTICE = 'Meta receives page and shopping activity, IP address, browser details and advertising cookie/click IDs for advertising measurement and optimization. Optional customer matching shares email, phone, name and customer ID with Meta. Ordering works without acceptance. Withdraw future sharing in Cookie settings; prior sharing is not undone.';
const KEY = 'aziz_ad_choices';
const VISITOR = 'aziz_consent_visitor';
export interface AdChoice { id: string; advertising: boolean; matching: boolean; region: string; notice_version: string; created_at: string }
export function readAdChoice(): AdChoice | null {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c?.notice_version === NOTICE_VERSION ? c : null; } catch { return null; }
}
export function advertisingAllowed() { return readAdChoice()?.advertising === true && localStorage.getItem('meta_pixel_consent') !== 'denied'; }
export function matchingAllowed() { return advertisingAllowed() && readAdChoice()?.matching === true; }
export function openCookieSettings() { window.dispatchEvent(new Event('open-cookie-settings')); }
export async function saveAdChoice(advertising: boolean, matching: boolean, region: string) {
  let visitor = localStorage.getItem(VISITOR);
  if (!visitor) { visitor = crypto.randomUUID(); localStorage.setItem(VISITOR, visitor); }
  // Stop immediately on withdrawal, including retries while the record saves.
  if (!advertising) localStorage.setItem('meta_pixel_consent', 'denied');
  const { data, error } = await supabase.functions.invoke('ad-consent', { body: { visitor_id: visitor, advertising, matching, region } });
  if (error || !data?.id) throw new Error('Your choice could not be saved. Please try again.');
  localStorage.setItem(KEY, JSON.stringify(data));
  localStorage.setItem('meta_pixel_consent', advertising ? 'granted' : 'denied');
  window.dispatchEvent(new Event('ad-consent-change'));
  return data as AdChoice;
}
const REQUIRED = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE GB CH'.split(' '));
export function regionNeedsConsent(region: string) { return REQUIRED.has(region) || region === 'XX' || region === 'T1'; }
let regionPromise: Promise<string> | undefined;
export function resolveAdRegion(): Promise<string> {
  regionPromise ??= (async () => {
    try {
      const r = await fetch('/cdn-cgi/trace', { signal: AbortSignal.timeout(2000) });
      if (!r.ok) return 'XX';
      const entries = Object.fromEntries((await r.text()).trim().split('\n').map(line => line.split('=')));
      if (entries.h !== window.location.hostname || !/^[A-Z]{2}$/.test(entries.loc || '')) return 'XX';
      return entries.loc;
    } catch { return 'XX'; }
  })();
  return regionPromise;
}