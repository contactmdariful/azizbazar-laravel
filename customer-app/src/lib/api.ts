/** Talks to the same azizbazar.com API the website uses; a signed-in customer's session is kept in secure storage. */
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://azizbazar.com').replace(/\/$/, '');
export const API = `${SITE}/api`;
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
const OFFLINE = 'ইন্টারনেট সংযোগ নেই অথবা সার্ভারে পৌঁছানো যাচ্ছে না।';

export interface Session { access_token: string; refresh_token: string; expires_at: number; phone: string }
const KEY = 'ab_shop_session';
const store = Platform.OS === 'web'
  ? { get: async () => globalThis.localStorage?.getItem(KEY) ?? null, set: async (v: string) => globalThis.localStorage?.setItem(KEY, v), del: async () => globalThis.localStorage?.removeItem(KEY) }
  : { get: () => SecureStore.getItemAsync(KEY), set: (v: string) => SecureStore.setItemAsync(KEY, v), del: () => SecureStore.deleteItemAsync(KEY) };

let session: Session | null = null;
const listeners = new Set<(s: Session | null) => void>();
export const onSession = (fn: (s: Session | null) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const currentSession = () => session;
export async function setSession(next: Session | null) {
  session = next;
  try { await (next ? store.set(JSON.stringify(next)) : store.del()); } catch { /* storage unavailable: signed in until the app closes */ }
  listeners.forEach((l) => l(next));
}
export async function loadSession() {
  try { const raw = await store.get(); session = raw ? JSON.parse(raw) : null; } catch { session = null; }
  listeners.forEach((l) => l(session));
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = '', public body: any = null) { super(message); }
}

async function send(path: string, data: unknown, token?: string) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch(`${API}${path}`, {
      method: 'POST', signal: ctl.signal, body: JSON.stringify(data),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    let json: any = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, ok: res.ok, json };
  } catch {
    throw new ApiError(OFFLINE, 0, 'offline');
  } finally {
    clearTimeout(timer);
  }
}

let refreshing: Promise<void> | null = null;
function refresh(): Promise<void> {
  refreshing ??= (async () => {
    const old = session;
    if (!old) return;
    const res = await send('/auth/refresh', { refresh_token: old.refresh_token });
    const s = res.json?.data?.session;
    if (res.ok && s) await setSession({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, phone: old.phone });
    else if (res.status === 401 || res.status === 400) await setSession(null);
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function request(path: string, data: unknown) {
  if (session && session.expires_at * 1000 < Date.now() + 60_000) await refresh();
  let res = await send(path, data, session?.access_token);
  if (res.status === 401 && session) { await refresh(); res = await send(path, data, session?.access_token); }
  return res;
}

function fail(res: { status: number; json: any }): ApiError {
  const e = res.json?.error;
  const message = typeof e === 'string' ? e : e?.message || res.json?.message;
  return new ApiError(message || (res.status === 429 ? 'একটু পরে আবার চেষ্টা করুন।' : 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।'), res.status, typeof e === 'object' ? e?.code ?? '' : '', res.json);
}

/** /api/functions/<name>: the answer itself, or an error carrying the server's message. */
export async function fn<T = any>(name: string, data: Record<string, unknown>): Promise<T> {
  const res = await request(`/functions/${name}`, data);
  if (!res.ok || res.json?.error) throw fail(res);
  return res.json as T;
}

export async function login(phone: string, email: string, password: string) {
  const res = await send('/auth/login', { email, password });
  const s = res.json?.data?.session;
  if (!res.ok || !s) throw new ApiError(res.status === 429 ? 'একটু পরে আবার চেষ্টা করুন।' : 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়।', res.status);
  await setSession({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, phone });
}
export async function logout() {
  try { if (session) await send('/auth/logout', {}, session.access_token); } catch { /* offline: forget it here anyway */ }
  await setSession(null);
}

type Filter = { col: string; op: string; val: unknown; not: boolean };
/** A table read or write through the same gateway as the website (row rules are enforced on the server). */
export async function db<T = any>(q: {
  table: string; action?: 'select' | 'insert' | 'delete'; select?: string; eq?: Record<string, unknown>; in?: Record<string, unknown[]>;
  order?: [string, boolean][]; range?: [number, number]; limit?: number; values?: unknown; single?: boolean;
}): Promise<T> {
  const filters: Filter[] = [
    ...Object.entries(q.eq ?? {}).map(([col, val]) => ({ col, op: 'eq', val, not: false })),
    ...Object.entries(q.in ?? {}).map(([col, val]) => ({ col, op: 'in', val, not: false })),
  ];
  const res = await request('/db', {
    table: q.table, action: q.action ?? 'select', select: q.select ?? '*', filters, or: [],
    order: (q.order ?? []).map(([col, asc]) => ({ col, asc, nullsFirst: null })), range: q.range, limit: q.limit, values: q.values,
    ...(q.single ? { single: 'maybe' } : {}),
  });
  if (!res.ok || res.json?.error) throw fail(res);
  return res.json?.data as T;
}

export const imageUrl = (u?: string | null) => (!u ? undefined : /^(https?:|data:|blob:)/.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`);
