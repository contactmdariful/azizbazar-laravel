// Courier rating providers: pure adapters, normalization and provider chain.
// No Deno/npm imports so both edge functions and vitest can use it.
import { checkBdCourierHistoryDetailed, type CourierStats } from './bdcourier-history.ts';

export type RatingProviderId = 'bdcourier' | 'steadfast' | 'pathao';
export const RATING_PROVIDERS: RatingProviderId[] = ['steadfast', 'bdcourier', 'pathao'];
export const PROVIDER_LABELS: Record<RatingProviderId, string> = { bdcourier: 'BD Courier', steadfast: 'Steadfast', pathao: 'Pathao' };
export const RATING_CACHE_VERSION = 3;
export const STEADFAST_BASE_URL = 'https://portal.packzy.com/api/v1';

export interface RatingConfig {
  primary: RatingProviderId | null;
  fallback: RatingProviderId | null;
  cache_hours: number;
  providers: Record<RatingProviderId, { enabled: boolean }>;
}
export const DEFAULT_RATING_CONFIG: RatingConfig = {
  primary: 'steadfast', fallback: null, cache_hours: 24,
  providers: { steadfast: { enabled: true }, bdcourier: { enabled: false }, pathao: { enabled: false } },
};
const isProvider = (v: unknown): v is RatingProviderId => typeof v === 'string' && (RATING_PROVIDERS as string[]).includes(v);

export function readRatingConfig(raw: unknown): RatingConfig {
  // deno-lint-ignore no-explicit-any
  const r = (raw && typeof raw === 'object' ? raw : {}) as any;
  const providers = { ...DEFAULT_RATING_CONFIG.providers };
  for (const id of RATING_PROVIDERS) {
    if (typeof r.providers?.[id]?.enabled === 'boolean') providers[id] = { enabled: r.providers[id].enabled };
  }
  // Pathao's rating flow is not verified yet: never active.
  providers.pathao = { enabled: false };
  const hours = Number(r.cache_hours);
  const primary = r.primary === null ? null : isProvider(r.primary) ? r.primary : DEFAULT_RATING_CONFIG.primary;
  const fallback = isProvider(r.fallback) && r.fallback !== primary ? r.fallback : null;
  return { primary, fallback, cache_hours: Number.isFinite(hours) && hours >= 1 && hours <= 168 ? hours : 24, providers };
}

/** Returns 01XXXXXXXXX or null. */
export function normalizeBdMobile(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 30) return null;
  let d = input.replace(/[\s().\-]/g, '');
  if (!/^\+?\d+$/.test(d)) return null;
  d = d.replace(/^\+/, '');
  if (d.startsWith('00880')) d = '0' + d.slice(5);
  else if (d.startsWith('880')) d = '0' + d.slice(3);
  else if (/^1[3-9]\d{8}$/.test(d)) d = '0' + d;
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}
export const ratingCacheKey = (local: string) => '880' + local.slice(1);
export const maskPhone = (p: string) => p.length >= 8 ? `${p.slice(0, 3)}****${p.slice(-4)}` : '****';

export interface NormalizedRating {
  provider: RatingProviderId;
  status: 'success';
  phone: string;
  has_history: boolean;
  total_parcels: number | null;
  delivered_parcels: number | null;
  cancelled_parcels: number | null;
  returned_parcels: number | null;
  success_rate: number | null;
  cancellation_rate: number | null;
  return_rate: number | null;
  risk_label: string | null;
  risk_score: number | null;
  volume_range: string | null;
  total_reports: number | null;
  doubtful_reports: boolean | null;
  fraud_categories: string[];
  breakdown: Record<string, CourierStats>;
  raw_response: Record<string, unknown>;
  checked_at: string;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(String(v).replace(/%$/, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const pct = (v: unknown) => { const n = num(v); return n !== null && n <= 100 ? n : null; };

/** Maps only the fields Steadfast's /fraud_check/score actually returns. */
// deno-lint-ignore no-explicit-any
export function parseSteadfastScore(data: any, phone: string, now = new Date()): NormalizedRating | null {
  if (!data || typeof data !== 'object' || Number(data.status) !== 200) return null;
  const delivered = num(data.delivered_count), cancelled = num(data.cancelled_count);
  if (delivered === null && cancelled === null) return null;
  const d = delivered ?? 0, c = cancelled ?? 0;
  const has = d + c > 0;
  const successRate = has ? pct(data.delivery_ratio) : null;
  const { phone: _omit, ...raw } = data;
  const breakdown: Record<string, CourierStats> = has ? { steadfast: { success: d, cancel: c, total: d + c, ...(successRate !== null ? { rate: successRate } : {}) } } : {};
  return {
    provider: 'steadfast', status: 'success', phone, has_history: has,
    total_parcels: null, // Steadfast only reports a volume band, not a parcel total
    delivered_parcels: delivered, cancelled_parcels: cancelled, returned_parcels: null,
    success_rate: successRate, cancellation_rate: has ? pct(data.cancellation_ratio) : null, return_rate: has ? pct(data.return_ratio) : null,
    risk_label: typeof data.level === 'string' && data.level ? data.level : null,
    risk_score: num(data.score),
    volume_range: typeof data.volume_range === 'string' && data.volume_range ? data.volume_range : null,
    total_reports: num(data.total_reports),
    doubtful_reports: typeof data.doubtful_reports === 'boolean' ? data.doubtful_reports : null,
    fraud_categories: Array.isArray(data.fraud_categories) ? data.fraud_categories.filter((x: unknown) => typeof x === 'string') : [],
    breakdown, raw_response: raw, checked_at: now.toISOString(),
  };
}

export type FailureKind = 'timeout' | 'network' | 'server_error' | 'rate_limited' | 'auth_failed' | 'invalid_phone'
  | 'bad_response' | 'client_error' | 'not_configured' | 'disabled' | 'not_verified' | 'no_provider';
export interface ProviderFailure { provider: RatingProviderId | null; kind: FailureKind; status: number; message: string; cooldown?: boolean; resetAt?: string }
export type AdapterResult = { ok: true; result: NormalizedRating; failure?: never } | { ok: false; failure: ProviderFailure; result?: never };

export function classifyHttp(status: number, message: string): FailureKind {
  if (status === 429 || /limit/i.test(message) && status !== 401 && status !== 403) return 'rate_limited';
  if (status === 401 || status === 403) return 'auth_failed';
  if (status === 408) return 'timeout';
  if (status >= 500) return 'server_error';
  return 'client_error';
}
/** Fallback only for temporary outages; credential/phone errors are reported, never masked. */
export const fallbackAllowed = (f: ProviderFailure) => ['timeout', 'network', 'server_error', 'rate_limited'].includes(f.kind);

/** Provider-announced reset time from Retry-After / X-RateLimit-Reset (seconds, epoch or date) or body fields. */
// deno-lint-ignore no-explicit-any
export function parseResetAt(headers: Headers | null, data: any, now = Date.now()): string | undefined {
  const cands: unknown[] = [headers?.get('retry-after'), headers?.get('x-ratelimit-reset'), headers?.get('ratelimit-reset'),
    data?.retry_after, data?.reset_at, data?.reset, data?.resets_at];
  for (const c of cands) {
    if (c === null || c === undefined || c === '') continue;
    const n = Number(c);
    let t: number | null = null;
    if (Number.isFinite(n) && n > 0) t = n > 1e12 ? n : n > 1e9 ? n * 1000 : now + n * 1000;
    else { const d = Date.parse(String(c)); if (!Number.isNaN(d)) t = d; }
    if (t && t > now && t < now + 31 * 864e5) return new Date(t).toISOString();
  }
  return undefined;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').slice(0, 200);

export async function checkSteadfastScore(creds: { apiKey: string; secretKey: string }, phone: string, opts: { timeoutMs?: number; baseUrl?: string; fetchImpl?: typeof fetch } = {}): Promise<AdapterResult> {
  const local = normalizeBdMobile(phone);
  if (!local) return { ok: false, failure: { provider: 'steadfast', kind: 'invalid_phone', status: 0, message: 'Invalid Bangladesh mobile number.' } };
  if (!creds.apiKey || !creds.secretKey) return { ok: false, failure: { provider: 'steadfast', kind: 'not_configured', status: 0, message: 'Steadfast API key/secret are not saved in Couriers settings.' } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${(opts.baseUrl ?? STEADFAST_BASE_URL).replace(/\/$/, '')}/fraud_check/score/${local}`, {
      method: 'GET', signal: controller.signal,
      headers: { 'Api-Key': creds.apiKey, 'Secret-Key': creds.secretKey, Accept: 'application/json' },
    });
    const text = await res.text();
    // deno-lint-ignore no-explicit-any
    let data: any = null;
    try { data = JSON.parse(text); } catch { /* non-JSON */ }
    const status = res.ok && data && Number(data.status) && Number(data.status) !== 200 ? Number(data.status) : res.status;
    if (res.ok && status === 200) {
      const result = parseSteadfastScore(data, local);
      return result ? { ok: true, result } : { ok: false, failure: { provider: 'steadfast', kind: 'bad_response', status, message: 'Steadfast answered without delivery counts.' } };
    }
    const message = clean(String(data?.message || text.slice(0, 200) || `HTTP ${status}`));
    const kind = classifyHttp(status, message);
    if (kind === 'rate_limited') {
      const rl = [...res.headers.keys()].filter(h => /rate|retry|reset/i.test(h));
      console.log(`steadfast 429 headers=${rl.join(',') || 'none'} body_keys=${data ? Object.keys(data).join(',') : 'none'}`);
    }
    return { ok: false, failure: { provider: 'steadfast', kind, status, message, resetAt: kind === 'rate_limited' ? parseResetAt(res.headers, data) : undefined } };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { ok: false, failure: { provider: 'steadfast', kind: aborted ? 'timeout' : 'network', status: 0, message: aborted ? 'Steadfast did not answer in time.' : 'Could not reach Steadfast.' } };
  } finally { clearTimeout(timer); }
}

/** Wraps the existing BD Courier integration unchanged, adding a timeout and normalization. */
export async function checkBdCourierRating(apiKey: string, phone: string, baseUrl?: string, timeoutMs = 15000): Promise<AdapterResult> {
  const local = normalizeBdMobile(phone);
  if (!local) return { ok: false, failure: { provider: 'bdcourier', kind: 'invalid_phone', status: 0, message: 'Invalid Bangladesh mobile number.' } };
  if (!apiKey) return { ok: false, failure: { provider: 'bdcourier', kind: 'not_configured', status: 0, message: 'BD Courier API key is not saved.' } };
  const timeout = new Promise<'timeout'>(r => setTimeout(() => r('timeout'), timeoutMs));
  const out = await Promise.race([checkBdCourierHistoryDetailed(apiKey, local, baseUrl), timeout]);
  if (out === 'timeout') return { ok: false, failure: { provider: 'bdcourier', kind: 'timeout', status: 0, message: 'BD Courier did not answer in time.' } };
  if (!out.result) {
    const f = out.failure ?? { status: 0, message: 'BD Courier returned no data.', limitReached: false };
    const kind: FailureKind = f.limitReached ? 'rate_limited' : f.status === 0 ? 'network' : classifyHttp(f.status, f.message);
    return { ok: false, failure: { provider: 'bdcourier', kind, status: f.status, message: f.message } };
  }
  const r = out.result;
  return { ok: true, result: {
    provider: 'bdcourier', status: 'success', phone: local, has_history: r.totalDeliveries > 0 || r.rating !== null,
    total_parcels: r.totalDeliveries, delivered_parcels: r.totalSuccess, cancelled_parcels: r.totalCancel, returned_parcels: null,
    success_rate: r.rating, cancellation_rate: null, return_rate: null, risk_label: null, risk_score: null, volume_range: null,
    total_reports: null, doubtful_reports: null, fraud_categories: [], breakdown: r.courierData,
    raw_response: { couriers: Object.keys(r.courierData) }, checked_at: new Date().toISOString(),
  } };
}

export interface Attempt { provider: RatingProviderId; outcome: 'success' | 'failed' | 'skipped'; kind?: FailureKind; status?: number }
export interface ChainOutcome { result: NormalizedRating | null; failure: ProviderFailure | null; failures: ProviderFailure[]; attempts: Attempt[]; fallbackUsed: boolean }

/**
 * Tries the primary provider, then the fallback only for temporary failures.
 * Disabled providers are never called; providers in cooldown are skipped without a request.
 */
export async function runRatingChain(opts: {
  config: RatingConfig;
  adapters: Partial<Record<RatingProviderId, () => Promise<AdapterResult>>>;
  cooldown?: (p: RatingProviderId) => ProviderFailure | null;
}): Promise<ChainOutcome> {
  const { config, adapters } = opts;
  const attempts: Attempt[] = [];
  const failures: ProviderFailure[] = [];
  const tryOne = async (p: RatingProviderId): Promise<AdapterResult> => {
    if (!config.providers[p]?.enabled) return { ok: false, failure: { provider: p, kind: 'disabled', status: 0, message: `${PROVIDER_LABELS[p]} rating is disabled.` } };
    const cd = opts.cooldown?.(p);
    if (cd) { attempts.push({ provider: p, outcome: 'skipped', kind: cd.kind, status: cd.status }); return { ok: false, failure: { ...cd, cooldown: true } }; }
    const adapter = adapters[p];
    if (!adapter) {
      const kind: FailureKind = p === 'pathao' ? 'not_verified' : 'not_configured';
      attempts.push({ provider: p, outcome: 'skipped', kind });
      return { ok: false, failure: { provider: p, kind, status: 0, message: p === 'pathao' ? 'Pathao rating is not verified yet.' : `${PROVIDER_LABELS[p]} is not configured.` } };
    }
    const r = await adapter();
    attempts.push(r.ok ? { provider: p, outcome: 'success' } : { provider: p, outcome: 'failed', kind: r.failure!.kind, status: r.failure!.status });
    if (!r.ok) failures.push(r.failure!);
    return r;
  };
  if (!config.primary) return { result: null, failure: { provider: null, kind: 'no_provider', status: 0, message: 'No rating provider is selected.' }, failures, attempts, fallbackUsed: false };
  const first = await tryOne(config.primary);
  if (first.ok) return { result: first.result, failure: null, failures, attempts, fallbackUsed: false };
  const fb = config.fallback;
  if (fb && fb !== config.primary && config.providers[fb]?.enabled && fallbackAllowed(first.failure!)) {
    const second = await tryOne(fb);
    if (second.ok) return { result: second.result, failure: first.failure, failures, attempts, fallbackUsed: true };
  }
  return { result: null, failure: first.failure, failures, attempts, fallbackUsed: false };
}

/** Cooldown minutes after a failure; 0 = none. Auth failures wait for new credentials or a manual test. */
export function cooldownMinutes(p: RatingProviderId, kind: FailureKind) {
  if (kind === 'rate_limited') return p === 'bdcourier' ? 60 : 15;
  if (kind === 'auth_failed') return 360;
  if (kind === 'server_error' || kind === 'timeout' || kind === 'network') return 2;
  return 0;
}

/** Legacy fields the checkout, order list and cache columns already use. */
export function legacyFields(r: NormalizedRating) {
  const d = r.delivered_parcels ?? 0, c = r.cancelled_parcels ?? 0;
  const known = r.provider === 'bdcourier' ? (r.total_parcels ?? d + c) : d + c;
  return {
    rating: r.has_history ? Math.round(r.success_rate ?? 50) : 50,
    totalDeliveries: known, successfulDeliveries: d, failedDeliveries: c,
    source: (r.has_history ? 'courier' : 'new_customer') as 'courier' | 'new_customer',
  };
}

/** Normalized result safe to return to staff UI (no raw payload). */
export function publicNormalized(r: NormalizedRating) {
  const { raw_response: _raw, ...rest } = r;
  return rest;
}
