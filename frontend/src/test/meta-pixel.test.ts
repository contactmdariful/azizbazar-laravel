import { afterEach, expect, it, vi } from 'vitest';
import { NOTICE_VERSION } from '@/lib/adConsent';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/deviceId', () => ({ getDeviceId: () => 'device-test' }));
const delivery = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/lib/metaCapiTransport', () => ({ deliverMetaCapi: delivery }));
afterEach(() => { localStorage.clear(); vi.clearAllMocks(); vi.resetModules(); });
const accept = (matching = false) => localStorage.setItem('aziz_ad_choices', JSON.stringify({ id: 'choice', advertising: true, matching, notice_version: NOTICE_VERSION }));

it('pairs browser and server PageView with exactly the same event ID', async () => {
  const { setMetaConfig, trackMetaEvent } = await import('@/lib/metaPixel');
  const pixel = Object.assign(vi.fn(), { queue: [] }); window.fbq = pixel;
  accept();
  setMetaConfig({ pixel_id: '829369460019364', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false });
  await trackMetaEvent('PageView');
  const browser = pixel.mock.calls.find((call: unknown[]) => call[0] === 'track');
  expect(browser?.[1]).toBe('PageView');
  expect(delivery).toHaveBeenCalledTimes(1);
  expect(delivery.mock.calls[0][0].event_name).toBe('PageView');
  expect(delivery.mock.calls[0][0].event_id).toBe(browser?.[3].eventID);
  expect(browser?.[3].eventID).toMatch(/^[a-f0-9-]{36}$/);
});

it('suppresses browser and server events when consent is denied', async () => {
  const { setMetaConfig, trackMetaEvent } = await import('@/lib/metaPixel');
  window.fbq = Object.assign(vi.fn(), { queue: [] }); localStorage.setItem('meta_pixel_consent', 'denied');
  setMetaConfig({ pixel_id: '829369460019364', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false });
  await trackMetaEvent('PageView');
  expect(window.fbq).not.toHaveBeenCalled(); expect(delivery).not.toHaveBeenCalled();
});

it('passes normalized plain matching values as the third init argument only after acceptance', async () => {
  const { setMetaConfig, updateAdvancedMatching } = await import('@/lib/metaPixel');
  window.fbq = Object.assign(vi.fn(), { queue: [] }); accept(true);
  setMetaConfig({ pixel_id: '829369460019364', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false });
  await updateAdvancedMatching({ em: ' Customer@Example.com ', ph: '01712345678' });
  expect(window.fbq).toHaveBeenCalledWith('init', '829369460019364', { country: 'bd', em: 'customer@example.com', ph: '8801712345678' }, { agent: 'lovable' });
  expect(localStorage.getItem('meta_adv_match')).toBeNull();
});

it('measurement-only acceptance never shares customer details in either channel', async () => {
  const { setMetaConfig, trackMetaEvent } = await import('@/lib/metaPixel');
  const pixel = Object.assign(vi.fn(), { queue: [] }); window.fbq = pixel; accept(false);
  setMetaConfig({ pixel_id: '829369460019364', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false });
  await trackMetaEvent('InitiateCheckout', {}, { userData: { em: 'customer@example.com', ph: '01712345678' } });
  expect(delivery.mock.calls[0][0].user_data.em).toBeUndefined();
  expect(delivery.mock.calls[0][0].user_data.ph).toBeUndefined();
  expect(delivery.mock.calls[0][0].user_data.external_id).toBeUndefined();
  const calls = pixel.mock.calls;
  expect(calls.filter((c: unknown[]) => c[0] === 'init').every((c: any[]) => !c[2].em && !c[2].ph)).toBe(true);
});
it('fires browser Purchase with the same event ID the server uses', async () => {
  vi.resetModules();
  const { setMetaConfig, trackOrderPlaced } = await import('@/lib/metaPixel');
  const pixel = Object.assign(vi.fn(), { queue: [] }); window.fbq = pixel; accept(false);
  setMetaConfig({ pixel_id: '829369460019364', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false });
  await trackOrderPlaced('order-1', { value: 690, currency: 'BDT' });
  await new Promise(r => setTimeout(r, 10));
  const call = pixel.mock.calls.find(c => c[0] === 'track' && c[1] === 'Purchase');
  expect(call?.[3]).toEqual({ eventID: 'purchase-order-1' });
  expect(call?.[2].value).toBe(690);
});
