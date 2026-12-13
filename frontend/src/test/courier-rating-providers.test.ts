import { describe, it, expect, vi } from 'vitest';
import { checkSteadfastScore, normalizeBdMobile, parseSteadfastScore, readRatingConfig, runRatingChain, legacyFields, type AdapterResult, type RatingConfig } from '../../supabase/functions/_shared/courier-rating';

// Actual Steadfast /fraud_check/score response captured in the live test (phone redacted).
const LIVE = { status: 200, phone: '01911265947', score: null, level: null, reasons: [], scoring_disabled: true, doubtful_reports: false, total_reports: 0, delivery_ratio: 93, cancellation_ratio: 6, volume_band: 'high', volume_range: '25+', delivered_count: 27, cancelled_count: 2, fraud_categories: [], return_ratio: 6 };
const ok = (provider: 'steadfast' | 'bdcourier'): AdapterResult => ({ ok: true, result: { ...parseSteadfastScore(LIVE, '01911265947')!, provider } });
const fail = (kind: any, status = 0): AdapterResult => ({ ok: false, failure: { provider: 'steadfast', kind, status, message: 'x' } });
const cfg = (over: Partial<RatingConfig> = {}, bd = false): RatingConfig => ({ ...readRatingConfig({ providers: { steadfast: { enabled: true }, bdcourier: { enabled: bd } } }), ...over });

describe('courier rating providers', () => {
  it('starts with Steadfast primary, BD Courier and Pathao off, no fallback', () => {
    const c = readRatingConfig(undefined);
    expect(c.primary).toBe('steadfast'); expect(c.fallback).toBeNull();
    expect(c.providers).toEqual({ steadfast: { enabled: true }, bdcourier: { enabled: false }, pathao: { enabled: false } });
    expect(readRatingConfig({ providers: { pathao: { enabled: true } } }).providers.pathao.enabled).toBe(false);
  });
  it('normalizes Bangladeshi numbers and rejects invalid ones', () => {
    expect(normalizeBdMobile('+880 1911-265947')).toBe('01911265947');
    expect(normalizeBdMobile('8801911265947')).toBe('01911265947');
    expect(normalizeBdMobile('0121')).toBeNull();
    expect(normalizeBdMobile('')).toBeNull();
  });
  it('maps only real Steadfast fields and redacts the phone from the raw copy', () => {
    const r = parseSteadfastScore(LIVE, '01911265947')!;
    expect(r).toMatchObject({ delivered_parcels: 27, cancelled_parcels: 2, success_rate: 93, return_rate: 6, total_parcels: null, returned_parcels: null, risk_label: null, volume_range: '25+' });
    expect(r.raw_response).not.toHaveProperty('phone');
    expect(legacyFields(r)).toMatchObject({ rating: 93, totalDeliveries: 29, successfulDeliveries: 27, failedDeliveries: 2, source: 'courier' });
  });
  it('treats zero Steadfast history as a valid new-customer result', () => {
    const r = parseSteadfastScore({ ...LIVE, delivered_count: 0, cancelled_count: 0, delivery_ratio: 0 }, '01700000000')!;
    expect(r.has_history).toBe(false); expect(r.success_rate).toBeNull();
    expect(legacyFields(r).source).toBe('new_customer');
  });
  it('never calls a disabled BD Courier', async () => {
    const bd = vi.fn(async () => ok('bdcourier'));
    const out = await runRatingChain({ config: cfg({ fallback: 'bdcourier' }), adapters: { steadfast: async () => fail('server_error', 503), bdcourier: bd } });
    expect(bd).not.toHaveBeenCalled(); expect(out.result).toBeNull();
  });
  it('falls back on 503 only to an enabled fallback, labelled with the real provider', async () => {
    const out = await runRatingChain({ config: cfg({ fallback: 'bdcourier' }, true), adapters: { steadfast: async () => fail('server_error', 503), bdcourier: async () => ok('bdcourier') } });
    expect(out.fallbackUsed).toBe(true); expect(out.result?.provider).toBe('bdcourier');
  });
  it('falls back on 429 but not on wrong credentials', async () => {
    const bd = vi.fn(async () => ok('bdcourier'));
    expect((await runRatingChain({ config: cfg({ fallback: 'bdcourier' }, true), adapters: { steadfast: async () => fail('rate_limited', 429), bdcourier: bd } })).fallbackUsed).toBe(true);
    bd.mockClear();
    const out = await runRatingChain({ config: cfg({ fallback: 'bdcourier' }, true), adapters: { steadfast: async () => fail('auth_failed', 401), bdcourier: bd } });
    expect(bd).not.toHaveBeenCalled(); expect(out.failure?.kind).toBe('auth_failed');
  });
  it('makes no Steadfast request when Steadfast is disabled or cooling down', async () => {
    const sf = vi.fn(async () => ok('steadfast'));
    const off = readRatingConfig({ providers: { steadfast: { enabled: false } } });
    expect((await runRatingChain({ config: off, adapters: { steadfast: sf } })).failure?.kind).toBe('disabled');
    await runRatingChain({ config: cfg(), adapters: { steadfast: sf }, cooldown: () => ({ provider: 'steadfast', kind: 'rate_limited', status: 429, message: 'x' }) });
    expect(sf).not.toHaveBeenCalled();
  });
  it('rejects invalid phones and reports wrong keys without calling twice', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ status: 401, message: 'Unauthorized Access (invalid API credentials)' }), { status: 401 }));
    expect((await checkSteadfastScore({ apiKey: 'a', secretKey: 'b' }, '12345', { fetchImpl: f as any })).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
    const r = await checkSteadfastScore({ apiKey: 'a', secretKey: 'b' }, '01700000000', { fetchImpl: f as any });
    expect(r.ok ? null : r.failure!.kind).toBe('auth_failed'); expect(f).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(r)).not.toContain('"a"');
  });
  it('classifies a slow Steadfast as a timeout', async () => {
    const slow = ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('a'), { name: 'AbortError' }))))) as any;
    const r = await checkSteadfastScore({ apiKey: 'a', secretKey: 'b' }, '01700000000', { fetchImpl: slow, timeoutMs: 20 });
    expect(r.ok ? null : r.failure!.kind).toBe('timeout');
  });
});

import { parseResetAt } from "../../supabase/functions/_shared/courier-rating";
describe("provider reset time", () => {
  const now = Date.parse("2026-11-16T10:00:00Z");
  it("uses Retry-After seconds", () => {
    expect(parseResetAt(new Headers({ "retry-after": "600" }), null, now)).toBe("2026-11-16T10:10:00.000Z");
  });
  it("returns nothing when provider gives no reset", () => {
    expect(parseResetAt(new Headers(), { limit: 58, current: 58 }, now)).toBeUndefined();
  });
});
