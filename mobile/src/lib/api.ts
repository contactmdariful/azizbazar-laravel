/** Talks to the same azizbazar.com API the website uses, with the short session made from the PIN. */
import Constants from 'expo-constants';

export const SITE = (process.env.EXPO_PUBLIC_SITE_URL || 'https://azizbazar.com').replace(/\/$/, '');
export const API = (process.env.EXPO_PUBLIC_API_URL || `${SITE}/api`).replace(/\/$/, '');
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

let token: string | null = null;
export const setToken = (t: string | null) => { token = t; };
export const hasToken = () => !!token;

let onSessionLost: () => void = () => {};
export const setSessionLostHandler = (fn: () => void) => { onSessionLost = fn; };

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = '', public extra: Record<string, unknown> = {}) { super(message); }
}

const OFFLINE = 'ইন্টারনেট সংযোগ নেই অথবা সার্ভারে পৌঁছানো যাচ্ছে না।';

async function send(path: string, init: RequestInit, auth: boolean, timeoutMs: number): Promise<{ status: number; ok: boolean; json: any }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string>) };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${API}${path}`, { ...init, headers, signal: ctl.signal });
    let json: any = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, ok: res.ok, json };
  } catch {
    throw new ApiError(OFFLINE, 0, 'offline');
  } finally {
    clearTimeout(timer);
  }
}

/** A 401 on a signed-in call means the session ran out or the phone was signed out: back to the PIN screen. */
async function request(path: string, init: RequestInit, opts: { auth?: boolean; timeout?: number } = {}) {
  const auth = opts.auth !== false;
  const res = await send(path, init, auth, opts.timeout ?? 30000);
  if (auth && (res.status === 401 || (token && res.status === 403 && /sign in|unauthor/i.test(String(res.json?.error?.message ?? res.json?.error ?? ''))))) onSessionLost();
  return res;
}

const body = (data: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

function errorOf(res: { status: number; json: any }): ApiError {
  const e = res.json?.error;
  const message = typeof e === 'string' ? e : e?.message || res.json?.message;
  return new ApiError(message || (res.status === 429 ? 'একটু পরে আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.'), res.status, typeof e === 'object' ? e?.code ?? '' : '', typeof e === 'object' ? e ?? {} : {});
}

/** /api/app/* (sign-in, PIN, password). */
export async function appCall<T = any>(path: string, data: unknown, auth = false): Promise<T> {
  const res = await request(`/app/${path}`, body(data), { auth });
  if (!res.ok || res.json?.error) throw errorOf(res);
  return res.json?.data as T;
}

export async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await request('/rpc', body({ fn, args }));
  if (!res.ok || res.json?.error) throw errorOf(res);
  return res.json?.data as T;
}

export async function fn<T = any>(name: string, data: Record<string, unknown>): Promise<T> {
  const res = await request(`/functions/${name}`, body(data), { timeout: 60000 });
  if (!res.ok || res.json?.error) throw errorOf(res);
  return res.json as T;
}

type Filter = { col: string; op: string; val: unknown; not: boolean };
/** A table read/write through the same gateway the website uses (row rules are enforced on the server). */
export async function db<T = any>(q: {
  table: string; action?: 'select' | 'insert' | 'update' | 'delete'; select?: string; eq?: Record<string, unknown>;
  order?: (string | boolean)[]; limit?: number; values?: unknown; single?: boolean;
}): Promise<T> {
  const filters: Filter[] = Object.entries(q.eq ?? {}).map(([col, val]) => ({ col, op: 'eq', val, not: false }));
  const res = await request('/db', body({
    table: q.table, action: q.action ?? 'select', select: q.select ?? '*', filters, or: [],
    order: q.order?.length ? [{ col: String(q.order[0]), asc: q.order[1] !== false }] : [], limit: q.limit, values: q.values,
  }));
  if (!res.ok || res.json?.error) throw errorOf(res);
  const data = res.json?.data;
  return (q.single ? (Array.isArray(data) ? data[0] ?? null : data) : data) as T;
}

export async function upload(bucket: string, path: string, file: { uri: string; name: string; type: string }): Promise<string> {
  const fd = new FormData();
  fd.append('path', path);
  fd.append('upsert', 'true');
  if (file.uri.startsWith('blob:') || file.uri.startsWith('data:')) fd.append('file', await (await fetch(file.uri)).blob(), file.name);
  else fd.append('file', { uri: file.uri, name: file.name, type: file.type } as any);
  const res = await request(`/storage/${bucket}/upload`, { method: 'POST', body: fd }, { timeout: 90000 });
  if (!res.ok || res.json?.error) throw errorOf(res);
  return res.json?.path ?? path;
}

export async function signedUrl(bucket: string, path: string): Promise<string | null> {
  const res = await request(`/storage/${bucket}/sign`, body({ path, expiresIn: 3600 }));
  const u: string = res.json?.signedUrl || res.json?.signedURL || res.json?.data?.signedUrl || '';
  return res.ok && u ? (u.startsWith('http') ? u : `${SITE}${u}`) : null;
}

export const publicFile = (bucket: string, path: string) => `${SITE}/storage/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
/** Product images are stored as full URLs or as site-relative paths. */
export const imageUrl = (u?: string | null) => (!u ? undefined : /^(https?:|data:|blob:)/.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`);
