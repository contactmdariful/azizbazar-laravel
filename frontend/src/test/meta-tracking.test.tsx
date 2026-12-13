import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { deliverMetaCapi } from '@/lib/metaCapiTransport';

const mocks = vi.hoisted(() => ({
  track: vi.fn(), location: { pathname: '/', search: '' },
  config: { pixel_id: '829369460019364', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false, site_url: 'https://azizbazar.com' },
}));
vi.mock('react-router-dom', () => ({ useLocation: () => mocks.location }));
vi.mock('@/hooks/useMetaTrackingConfig', () => ({ useMetaTrackingConfig: () => ({ data: mocks.config }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/adConsent', () => ({ advertisingAllowed: () => true }));
vi.mock('@/lib/metaPixel', () => ({ initMetaPixel: vi.fn(), setMetaConfig: vi.fn(), trackMetaEvent: mocks.track }));
import { useMetaTracking } from '@/hooks/useMetaTracking';

beforeEach(() => { vi.clearAllMocks(); mocks.location = { pathname: '/', search: '' }; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('PageView coverage', () => {
  it('sends each route immediately with its captured URL and no stale callback', () => {
    vi.useFakeTimers();
    const { rerender } = renderHook(() => useMetaTracking());
    expect(mocks.track).toHaveBeenNthCalledWith(1, 'PageView', undefined, { eventSourceUrl: 'https://azizbazar.com/' });
    mocks.location = { pathname: '/shop', search: '?category=gadget' };
    rerender(); rerender(); vi.runAllTimers();
    expect(mocks.track).toHaveBeenCalledTimes(2);
    expect(mocks.track).toHaveBeenLastCalledWith('PageView', undefined, { eventSourceUrl: 'https://azizbazar.com/shop?category=gadget' });
  });
  it('keeps PageView alive and retries a temporary failure with the same ID', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: false, status: 502 }).mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) });
    vi.stubGlobal('fetch', fetcher);
    const sending = deliverMetaCapi({ event_name: 'PageView', event_id: 'same-page-id' }, () => true);
    await vi.runAllTimersAsync(); await sending;
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, options] of fetcher.mock.calls) {
      expect(options.keepalive).toBe(true);
      expect(JSON.parse(options.body).event_id).toBe('same-page-id');
    }
  });
  it('does not retry permanent rejection', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 400 });
    vi.stubGlobal('fetch', fetcher);
    await expect(deliverMetaCapi({ event_name: 'PageView' }, () => true)).rejects.toThrow('400');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('does not send after consent is denied', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    await deliverMetaCapi({ event_name: 'PageView' }, () => false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});