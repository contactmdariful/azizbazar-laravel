import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AppDevices, AppDownloadPrompt } from '@/components/reseller/mobileApp';

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const release = (ok: boolean) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => ({ version: '1.0.0', apk: '/downloads/ab-reseller.apk' }) }));
const phone = { id: 'd1', name: 'Redmi 12', platform: 'android', app_version: '1.0.0', has_pin: true, last_used_at: null };

describe('AB Reseller app on the web panel', () => {
  beforeEach(() => { localStorage.clear(); invoke.mockReset(); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('shows no download pop-up until an app is published', async () => {
    release(false);
    wrap(<AppDownloadPrompt />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers the download and stays closed after the reseller closes it', async () => {
    release(true);
    wrap(<AppDownloadPrompt />);
    expect((await screen.findByRole('link', { name: /download/i })).getAttribute('href')).toBe('/downloads/ab-reseller.apk');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    wrap(<AppDownloadPrompt />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('gives Android and iPhone their own buttons', async () => {
    release(true);
    wrap(<AppDownloadPrompt />);
    expect((await screen.findByRole('link', { name: /android/i })).getAttribute('href')).toBe('/downloads/ab-reseller.apk');
    fireEvent.click(screen.getByRole('button', { name: /iphone/i }));
    expect(screen.getByText('Add to Home Screen')).toBeTruthy();
  });

  it('resets the PIN of a phone, and staff pass the reseller id', async () => {
    release(false);
    invoke.mockResolvedValueOnce({ data: { devices: [phone] } }).mockResolvedValueOnce({ data: { devices: [{ ...phone, has_pin: false }] } });
    vi.stubGlobal('confirm', () => true);
    wrap(<AppDevices resellerId="r9" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reset PIN' }));
    await screen.findByText(/PIN not set/);
    expect(invoke).toHaveBeenLastCalledWith('reseller-app', { body: { action: 'reset_pin', device_id: 'd1', reseller_id: 'r9' } });
  });
});
