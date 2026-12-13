import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const mocks = vi.hoisted(() => ({ callbacks: new Map<string, (payload: unknown) => void>(), subscribe: null as null | ((status: string) => void), remove: vi.fn(), toast: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  channel: () => {
    const channel = {
      on: (_event: string, filter: { table: string }, cb: (payload: unknown) => void) => { mocks.callbacks.set(filter.table, cb); return channel; },
      subscribe: (cb: (status: string) => void) => { mocks.subscribe = cb; return channel; },
    };
    return channel;
  }, removeChannel: mocks.remove,
} }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
import { useOrdersRealtime } from '@/hooks/useOrdersRealtime';

describe('live parcel updates', () => {
  let client: QueryClient;
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); mocks.callbacks.clear(); client = new QueryClient(); });
  afterEach(() => { client.clear(); vi.useRealTimers(); });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

  it('refreshes on reconnect and every 30 seconds even with a subscribed socket', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result, unmount } = renderHook(() => useOrdersRealtime(), { wrapper });
    await act(async () => { mocks.subscribe?.('SUBSCRIBED'); });
    expect(result.current.connected).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['admin-orders'] });
    invalidate.mockClear();
    await act(async () => { await vi.advanceTimersByTimeAsync(29999); });
    expect(invalidate).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['admin-orders'] });
    unmount();
    invalidate.mockClear();
    await vi.advanceTimersByTimeAsync(30000);
    expect(invalidate).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });

  it('announces a changed courier status with an ID-only old payload, not an unchanged check', async () => {
    client.setQueryData(['admin-orders', 'page'], { rows: [{ id: 'parcel-1', courier_status: 'in_transit' }] });
    const { unmount } = renderHook(() => useOrdersRealtime(), { wrapper });
    act(() => { mocks.callbacks.get('orders')?.({ eventType: 'UPDATE', old: { id: 'parcel-1' }, new: { id: 'parcel-1', order_number: 'ORD-1', courier_status: 'in_transit' } }); });
    expect(mocks.toast).not.toHaveBeenCalled();
    act(() => { mocks.callbacks.get('orders')?.({ eventType: 'UPDATE', old: { id: 'parcel-1' }, new: { id: 'parcel-1', order_number: 'ORD-1', courier_status: 'delivered' } }); });
    expect(mocks.toast).toHaveBeenCalledTimes(1);
    expect(mocks.toast.mock.calls[0][0].title).toContain('ORD-1');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    unmount();
  });
});