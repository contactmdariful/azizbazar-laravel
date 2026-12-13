import { supabase } from '@/integrations/supabase/client';
export const NOTICE_VERSION = '2026-11-01-meta-v1';
export const AD_NOTICE = 'Meta receives page and shopping activity, IP address, browser details and advertising cookie/click IDs for advertising measurement and optimization, run automatically for this Bangladesh store. Customer matching (sharing email, phone or name with Meta) stays off unless we turn it on ourselves.';
const KEY = 'aziz_ad_choices';
const VISITOR = 'aziz_consent_visitor';
export interface AdChoice { id: string; advertising: boolean; matching: boolean; region: string; notice_version: string; created_at: string }
export function readAdChoice(): AdChoice | null {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c?.notice_version === NOTICE_VERSION ? c : null; } catch { return null; }
}
export function advertisingAllowed() { return readAdChoice()?.advertising === true; }
export function matchingAllowed() { return advertisingAllowed() && readAdChoice()?.matching === true; }
export async function saveAdChoice(advertising: boolean, matching: boolean, region: string) {
  let visitor = localStorage.getItem(VISITOR);
  if (!visitor) { visitor = crypto.randomUUID(); localStorage.setItem(VISITOR, visitor); }
  const { data, error } = await supabase.functions.invoke('ad-consent', { body: { visitor_id: visitor, advertising, matching, region } });
  if (error || !data?.id) throw new Error('Could not record the measurement choice');
  localStorage.setItem(KEY, JSON.stringify(data));
  window.dispatchEvent(new Event('ad-consent-change'));
  return data as AdChoice;
}
