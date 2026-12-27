import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryObserver } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { createAppQueryClient } from '@/lib/liveData';

const start = <T,>(q: PromiseLike<T>): Promise<any> => (async () => await q)();
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

describe('data client: busy server and errors', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('retries a read after 429 and returns the data', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(429, { message: 'Too Many Attempts.' })).mockResolvedValueOnce(json(200, { data: [{ role: 'admin' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const p = start(supabase.from('user_roles').select('role').eq('user_id', 'u1'));
    await vi.advanceTimersByTimeAsync(5000);
    const r = await p;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(r.error).toBeNull();
    expect(r.data).toEqual([{ role: 'admin' }]);
  });

  it('reports a server failure as an error instead of empty data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('<html>500</html>', { status: 500 })));
    const p = start(supabase.from('products').select('id'));
    await vi.advanceTimersByTimeAsync(10000);
    const r = await p;
    expect(r.data).toBeNull();
    expect(r.error?.message).toMatch(/Server error \(500\)/);
  });

  it('does not repeat a write after a server error (it may have run)', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const p = start(supabase.from('orders').update({ notes: 'x' }).eq('id', '1'));
    await vi.advanceTimersByTimeAsync(10000);
    const r = await p;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r.error).not.toBeNull();
  });

  it('rpc 429 with no body becomes an error after retries', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(429, { message: 'Too Many Attempts.' }, { 'Retry-After': '1' })));
    const p = start(supabase.rpc('reseller_home'));
    await vi.advanceTimersByTimeAsync(10000);
    const r = await p;
    expect(r.error?.message).toMatch(/busy/);
  });

  it('a successful table write announces that data changed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { data: [{ id: '1' }] })));
    const seen = vi.fn();
    window.addEventListener('az:data-changed', seen);
    await supabase.from('orders').update({ notes: 'x' }).eq('id', '1');
    await supabase.from('orders').select('id');
    window.removeEventListener('az:data-changed', seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('live data: screens refresh after a change', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('refetches the queries on screen after any successful mutation', async () => {
    const qc = createAppQueryClient();
    let n = 0;
    const obs = new QueryObserver(qc, { queryKey: ['orders-list'], queryFn: async () => ++n, staleTime: Infinity });
    const unsub = obs.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(10);
    expect(n).toBe(1);
    await qc.getMutationCache().build(qc, { mutationFn: async () => 'ok' }).execute(undefined);
    await vi.advanceTimersByTimeAsync(1500);
    expect(n).toBe(2);
    await qc.getMutationCache().build(qc, { mutationFn: async () => 'ok', meta: { refresh: false } }).execute(undefined);
    await vi.advanceTimersByTimeAsync(1500);
    expect(n).toBe(2);
    unsub();
  });

  it('a write outside a mutation refreshes only right after a click or key press', async () => {
    const qc = createAppQueryClient();
    let n = 0;
    const obs = new QueryObserver(qc, { queryKey: ['x'], queryFn: async () => ++n, staleTime: Infinity });
    const unsub = obs.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(5000);
    window.dispatchEvent(new Event('az:data-changed'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(n).toBe(1);
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('az:data-changed'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(n).toBe(2);
    unsub();
  });
});
