// Laravel-backed replacement for the supabase-js client. Same call shapes the app already uses
// (from().select()..., rpc, functions.invoke, auth.*, storage.from(), channel()), so no screen had to change.
import type { Database } from './types';

type Json = any;
type Err = { message: string; code?: string; details?: string | null; hint?: string | null; status?: number; name?: string; context?: Response } | null;

export const API_URL: string = ((import.meta as any).env?.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';
/** Origin that serves /storage/<bucket>/<path> (same site by default). */
const FILES_ORIGIN: string = ((import.meta as any).env?.VITE_FILES_URL as string | undefined)?.replace(/\/$/, '') || '';
export const FUNCTIONS_URL = `${API_URL}/functions`;
/** Absolute URL for display (e.g. webhook address shown in courier settings). */
export const absoluteFunctionsUrl = () => (FUNCTIONS_URL.startsWith('http') ? FUNCTIONS_URL : `${window.location.origin}${FUNCTIONS_URL}`);

// ---------------------------------------------------------------- session
const KEY = 'azizbazar-auth-v1';
export interface Session { access_token: string; refresh_token: string; expires_in: number; expires_at: number; token_type: string; user: any }
type Listener = (event: string, session: Session | null) => void;

const listeners = new Set<Listener>();
let current: Session | null = null;
let loaded = false;
let refreshing: Promise<Session | null> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function read(): Session | null {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function write(s: Session | null) {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* storage may be blocked */ }
}
function emit(event: string, s: Session | null) { listeners.forEach((l) => { try { l(event, s); } catch (e) { console.error(e); } }); }

function schedule() {
  clearTimeout(timer);
  if (!current) return;
  const ms = Math.max(5_000, current.expires_at * 1000 - Date.now() - 60_000);
  timer = setTimeout(() => { void refresh(); }, Math.min(ms, 2 ** 31 - 1));
}
function setCurrent(s: Session | null, event?: string) {
  current = s; write(s); schedule();
  if (event) emit(event, s);
}
function load() {
  if (loaded) return;
  loaded = true;
  current = read();
  schedule();
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const next = read();
    if ((next?.access_token ?? null) !== (current?.access_token ?? null)) { current = next; schedule(); emit(next ? 'TOKEN_REFRESHED' : 'SIGNED_OUT', next); }
  });
}

async function raw(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<Response> {
  load();
  const headers = new Headers(init.headers);
  if (init.auth !== false && current?.access_token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${current.access_token}`);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  return fetch(`${API_URL}${path}`, { ...init, headers });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Statuses that mean "the server did not handle this request" (busy / overloaded / gateway), worth one more try. */
const BUSY = new Set([429, 502, 503, 504]);
const waitFor = (res: Response | null, attempt: number) => {
  const ra = Number(res?.headers.get('Retry-After'));
  return Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 8000) : [600, 1500, 3500][attempt] ?? 3500;
};

/**
 * fetch with one automatic refresh+retry when the access token has expired, and short retries when the
 * server is busy (429) or a gateway hiccups. `safe` requests (reads) are also retried on network errors and
 * 502/503/504; writes are only retried on 429, which Laravel returns before running the request.
 */
async function call(path: string, init: RequestInit = {}, safe = false): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await raw(path, init);
    } catch (e) {
      if (!safe || attempt >= 2) throw e;
      await sleep(waitFor(null, attempt));
      continue;
    }
    if (res.status === 401 && current?.refresh_token) {
      const s = await refresh();
      if (s) res = await raw(path, init);
    }
    const retry = res.status === 429 || (safe && BUSY.has(res.status));
    if (!retry || attempt >= 2) return res;
    await sleep(waitFor(res, attempt));
  }
}

/** Turn any non-OK answer without our own { error } shape (429, 500 HTML/JSON, proxy pages) into a real error. */
async function readJson(res: Response): Promise<any> {
  const j = await res.json().catch(() => null);
  if (res.ok && j) return j;
  if (j?.error) return j;
  const msg = res.status === 429 ? 'The server is busy. Please try again in a moment.' : (j?.message && res.status < 500 ? j.message : `Server error (${res.status}). Please try again.`);
  return { ...(j || {}), data: null, error: { message: msg, code: String(res.status), status: res.status } };
}

/** Writes tell the app that data changed, so open screens refresh themselves (see App.tsx). */
const notifyWrite = () => { try { window.dispatchEvent(new Event('az:data-changed')); } catch { /* not in a browser */ } };

function refresh(): Promise<Session | null> {
  load();
  if (!current?.refresh_token) return Promise.resolve(null);
  if (refreshing) return refreshing;
  const rt = current.refresh_token;
  refreshing = (async () => {
    try {
      const res = await raw('/auth/refresh', { method: 'POST', auth: false, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) });
      const j = await res.json().catch(() => null);
      if (res.ok && j?.data?.session) { setCurrent(j.data.session, 'TOKEN_REFRESHED'); return j.data.session as Session; }
      if (res.status === 401 || res.status === 400) setCurrent(null, 'SIGNED_OUT');
      return null;
    } catch { return null; } finally { refreshing = null; }
  })();
  return refreshing;
}

const authErr = (j: any, status: number): Err => j?.error ? { name: 'AuthApiError', message: j.error.message, status: j.error.status ?? status, code: j.error.code } : { name: 'AuthApiError', message: 'Request failed', status };

const auth = {
  async getSession() {
    load();
    if (current && current.expires_at * 1000 < Date.now() + 10_000) await refresh();
    return { data: { session: current }, error: null as Err };
  },
  async getUser(jwt?: string) {
    load();
    if (!jwt && !current) return { data: { user: null }, error: { name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 } as Err };
    const res = await (jwt ? raw('/auth/user', { headers: { Authorization: `Bearer ${jwt}` } }) : call('/auth/user'));
    const j = await res.json().catch(() => null);
    return res.ok ? { data: { user: j.data.user }, error: null as Err } : { data: { user: null }, error: authErr(j, res.status) };
  },
  onAuthStateChange(cb: Listener) {
    load();
    listeners.add(cb);
    setTimeout(() => cb('INITIAL_SESSION', current), 0);
    return { data: { subscription: { unsubscribe: () => { listeners.delete(cb); } } } };
  },
  async signInWithPassword({ email, password }: { email: string; password: string }) {
    const res = await raw('/auth/login', { method: 'POST', auth: false, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.data?.session) return { data: { user: null, session: null }, error: authErr(j, res.status) };
    setCurrent(j.data.session, 'SIGNED_IN');
    return { data: { user: j.data.user, session: j.data.session as Session }, error: null as Err };
  },
  async signOut() {
    load();
    if (current) { try { await raw('/auth/logout', { method: 'POST' }); } catch { /* offline */ } }
    setCurrent(null, 'SIGNED_OUT');
    return { error: null as Err };
  },
  async refreshSession() {
    const s = await refresh();
    return s ? { data: { session: s, user: s.user }, error: null as Err } : { data: { session: null, user: null }, error: { name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 } as Err };
  },
  async setSession({ access_token, refresh_token }: { access_token: string; refresh_token: string }) {
    const res = await raw('/auth/user', { headers: { Authorization: `Bearer ${access_token}` } });
    const j = await res.json().catch(() => null);
    if (!res.ok) return { data: { user: null, session: null }, error: authErr(j, res.status) };
    const s: Session = { access_token, refresh_token, token_type: 'bearer', expires_in: 604800, expires_at: Math.floor(Date.now() / 1000) + 604800 - 60, user: j.data.user };
    setCurrent(s, 'SIGNED_IN');
    return { data: { user: s.user, session: s }, error: null as Err };
  },
  async updateUser(attrs: { password?: string; data?: Record<string, unknown>; email?: string }) {
    const res = await call('/auth/user', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(attrs) });
    const j = await res.json().catch(() => null);
    if (!res.ok) return { data: { user: null }, error: authErr(j, res.status) };
    if (current) { current = { ...current, user: j.data.user }; write(current); emit('USER_UPDATED', current); }
    return { data: { user: j.data.user }, error: null as Err };
  },
  async resetPasswordForEmail(email: string, opts: { redirectTo?: string } = {}) {
    const res = await raw('/auth/recover', { method: 'POST', auth: false, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, redirect_to: opts.redirectTo }) });
    const j = await res.json().catch(() => null);
    return res.ok ? { data: {}, error: null as Err } : { data: null, error: authErr(j, res.status) };
  },
};

/** Password-reset links carry ?recovery_token=…&email=…: swap them for a session and announce PASSWORD_RECOVERY. */
async function consumeRecoveryLink() {
  try {
    const u = new URL(window.location.href);
    const token = u.searchParams.get('recovery_token'); const email = u.searchParams.get('email');
    if (!token || !email) return;
    u.searchParams.delete('recovery_token'); u.searchParams.delete('email');
    window.history.replaceState({}, '', u.pathname + (u.search || '') + u.hash);
    const res = await raw('/auth/verify-recovery', { method: 'POST', auth: false, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, email }) });
    const j = await res.json().catch(() => null);
    if (res.ok && j?.data?.session) { setCurrent(j.data.session, 'SIGNED_IN'); setTimeout(() => emit('PASSWORD_RECOVERY', current), 50); }
  } catch { /* ignore */ }
}
if (typeof window !== 'undefined') { load(); void consumeRecoveryLink(); }

// ---------------------------------------------------------------- tables
async function dbCall(req: Json): Promise<{ data: Json; count: number | null; error: Err; status: number; statusText: string }> {
  try {
    const read = req.action === 'select';
    const res = await call('/db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) }, read);
    const j = await readJson(res);
    const error: Err = j.error ? { ...j.error, name: 'PostgrestError' } : null;
    if (!read && !error) notifyWrite();
    return { data: error ? null : j.data, count: j.count ?? null, error, status: error ? 400 : 200, statusText: error ? 'Bad Request' : 'OK' };
  } catch (e) {
    return { data: null, count: null, error: { message: (e as Error).message || 'Network error', code: '', name: 'FetchError' }, status: 0, statusText: '' };
  }
}

class Query implements PromiseLike<any> {
  private req: Json;
  private throwErr = false;
  constructor(table: string) { this.req = { table, action: 'select', filters: [], or: [], order: [] }; }

  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    if (this.req.action === 'select') this.req.select = cols; else this.req.returning = cols;
    if (opts?.count) this.req.count = opts.count;
    if (opts?.head) this.req.head = true;
    return this;
  }
  insert(values: Json, opts?: { count?: string }) { Object.assign(this.req, { action: 'insert', values }); if (opts?.count) this.req.count = opts.count; return this; }
  upsert(values: Json, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) { Object.assign(this.req, { action: 'upsert', values, onConflict: opts?.onConflict ?? null, ignoreDuplicates: !!opts?.ignoreDuplicates }); return this; }
  update(values: Json) { Object.assign(this.req, { action: 'update', values }); return this; }
  delete() { this.req.action = 'delete'; return this; }

  private f(col: string, op: string, val: unknown, not = false) { this.req.filters.push({ col, op, val, not }); return this; }
  eq(c: string, v: unknown) { return this.f(c, 'eq', v); }
  neq(c: string, v: unknown) { return this.f(c, 'neq', v); }
  gt(c: string, v: unknown) { return this.f(c, 'gt', v); }
  gte(c: string, v: unknown) { return this.f(c, 'gte', v); }
  lt(c: string, v: unknown) { return this.f(c, 'lt', v); }
  lte(c: string, v: unknown) { return this.f(c, 'lte', v); }
  like(c: string, v: string) { return this.f(c, 'like', v); }
  ilike(c: string, v: string) { return this.f(c, 'ilike', v); }
  is(c: string, v: unknown) { return this.f(c, 'is', v); }
  in(c: string, v: unknown[]) { return this.f(c, 'in', v); }
  contains(c: string, v: unknown) { return this.f(c, 'contains', v); }
  not(c: string, op: string, v: unknown) { return this.f(c, op, v, true); }
  filter(c: string, op: string, v: unknown) { return this.f(c, op, v); }
  match(obj: Record<string, unknown>) { Object.entries(obj).forEach(([k, v]) => this.f(k, 'eq', v)); return this; }
  or(expr: string) { this.req.or.push(expr); return this; }
  // referencedTable: order/limit the rows of an embedded relation (sent as "alias.col" / embedLimit[alias]).
  order(col: string, o?: { ascending?: boolean; nullsFirst?: boolean; referencedTable?: string; foreignTable?: string }) {
    const ref = o?.referencedTable ?? o?.foreignTable;
    this.req.order.push({ col: ref ? `${ref}.${col}` : col, asc: o?.ascending !== false, nullsFirst: o?.nullsFirst ?? null });
    return this;
  }
  limit(n: number, o?: { referencedTable?: string; foreignTable?: string }) {
    const ref = o?.referencedTable ?? o?.foreignTable;
    if (ref) (this.req.embedLimit ??= {})[ref] = n; else this.req.limit = n;
    return this;
  }
  range(a: number, b: number) { this.req.range = [a, b]; return this; }
  single() { this.req.single = 'single'; return this; }
  maybeSingle() { this.req.single = 'maybe'; return this; }
  abortSignal(_s: AbortSignal) { return this; }
  throwOnError() { this.throwErr = true; return this; }
  returns() { return this; }

  then<R1 = any, R2 = never>(ok?: ((v: any) => R1 | PromiseLike<R1>) | null, bad?: ((r: unknown) => R2 | PromiseLike<R2>) | null): Promise<R1 | R2> {
    return dbCall(this.req).then((r) => { if (this.throwErr && r.error) throw Object.assign(new Error(r.error.message), r.error); return r; }).then(ok, bad);
  }
}

// ---------------------------------------------------------------- rpc / functions / storage
function rpc(fn: string, args: Json = {}, _opts?: unknown): PromiseLike<any> {
  return (async () => {
    try {
      const res = await call('/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn, args }) });
      const j = await readJson(res);
      return { data: j.data ?? null, error: j.error ? { ...j.error, name: 'PostgrestError' } : null, count: null, status: res.status, statusText: res.statusText };
    } catch (e) { return { data: null, error: { message: (e as Error).message, name: 'FetchError' }, count: null, status: 0, statusText: '' }; }
  })() as PromiseLike<any>;
}

const functions = {
  async invoke(name: string, opts: { body?: Json; headers?: Record<string, string>; method?: string } = {}) {
    try {
      const method = opts.method || 'POST';
      const hasBody = opts.body !== undefined && method !== 'GET';
      const res = await call(`/functions/${name}`, { method, headers: { ...(hasBody ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) }, body: hasBody ? JSON.stringify(opts.body) : undefined }, method === 'GET');
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('json') ? await res.clone().json().catch(() => null) : await res.clone().text();
      if (!res.ok) return { data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { name: 'FunctionsHttpError', context: res }) };
      return { data, error: null as Err };
    } catch (e) { return { data: null, error: Object.assign(new Error((e as Error).message), { name: 'FunctionsFetchError' }) }; }
  },
};

const publicUrl = (bucket: string, path: string) => `${FILES_ORIGIN}/storage/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;

const storage = {
  from(bucket: string) {
    const fail = (j: any, status: number) => ({ message: j?.message || j?.error || 'Storage error', statusCode: String(status), error: j?.error, name: 'StorageApiError' });
    return {
      async upload(path: string, file: Blob | File, opts: { upsert?: boolean; contentType?: string } = {}) {
        const fd = new FormData();
        fd.append('path', path); fd.append('upsert', opts.upsert ? 'true' : 'false');
        fd.append('file', opts.contentType && file.type !== opts.contentType ? new Blob([file], { type: opts.contentType }) : file, (file as File).name || 'file');
        const res = await call(`/storage/${bucket}/upload`, { method: 'POST', body: fd });
        const j = await res.json().catch(() => null);
        return res.ok ? { data: { path: j.path, id: j.Key, fullPath: j.Key }, error: null } : { data: null, error: fail(j, res.status) };
      },
      getPublicUrl(path: string) { return { data: { publicUrl: publicUrl(bucket, path) } }; },
      async createSignedUrl(path: string, expiresIn = 3600) {
        const res = await call(`/storage/${bucket}/sign`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, expiresIn }) });
        const j = await res.json().catch(() => null);
        if (!res.ok) return { data: null, error: fail(j, res.status) };
        const u = j.signedURL as string;
        return { data: { signedUrl: u.startsWith('http') ? u : `${FILES_ORIGIN}${u}`, path }, error: null };
      },
      async remove(paths: string[]) {
        const res = await call(`/storage/${bucket}/remove`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paths }) });
        const j = await res.json().catch(() => null);
        return res.ok ? { data: j, error: null } : { data: null, error: fail(j, res.status) };
      },
      async list(path = '', opts: { limit?: number; offset?: number; sortBy?: { column: string; order: string } } = {}) {
        const res = await call(`/storage/${bucket}/list`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, ...opts }) });
        const j = await res.json().catch(() => null);
        return res.ok ? { data: j, error: null } : { data: null, error: fail(j, res.status) };
      },
    };
  },
};

// ---------------------------------------------------------------- "realtime" by polling
type Handler = { filter: { event: string; table: string; schema?: string; filter?: string }; cb: (p: any) => void };

// Tables without updated_at are watched by the time their rows arrive.
export const STAMP_COLUMN: Record<string, string> = {
  order_events: 'created_at',
  order_courier_notes: 'created_at',
  order_return_items: 'created_at',
  order_items: 'created_at',
  pickup_batch_items: 'created_at',
  courier_tracking_events: 'received_at',
};

class Channel {
  private handlers: Handler[] = [];
  private timers: ReturnType<typeof setInterval>[] = [];
  constructor(readonly name: string) {}
  on(_type: string, filter: Handler['filter'], cb: Handler['cb']) { this.handlers.push({ filter, cb }); return this; }
  subscribe(statusCb?: (status: string) => void) {
    const byTable = new Map<string, Handler[]>();
    this.handlers.forEach((h) => byTable.set(h.filter.table, [...(byTable.get(h.filter.table) || []), h]));
    byTable.forEach((hs, table) => {
      let since = new Date().toISOString();
      const seen = new Map<string, string>();
      const column = STAMP_COLUMN[table] || 'updated_at';
      const tick = async () => {
        if (document.visibilityState === 'hidden' || !current) return;
        const { data, error } = await dbCall({ table, action: 'select', select: '*', filters: [{ col: column, op: 'gt', val: since }], order: [{ col: column, asc: true }], limit: 100 });
        if (error || !Array.isArray(data) || !data.length) return;
        for (const row of data) {
          const stamp = String(row[column]);
          if (seen.get(row.id) === stamp) continue;
          const isNew = !seen.has(row.id) && row.created_at && String(row.created_at) >= since;
          seen.set(row.id, stamp);
          const eventType = isNew ? 'INSERT' : 'UPDATE';
          hs.forEach((h) => { if (h.filter.event === '*' || h.filter.event === eventType) h.cb({ eventType, new: row, old: { id: row.id }, schema: 'public', table, errors: null }); });
        }
        since = String(data[data.length - 1][column]);
      };
      this.timers.push(setInterval(() => { void tick(); }, 10_000));
    });
    setTimeout(() => statusCb?.('SUBSCRIBED'), 0);
    return this;
  }
  unsubscribe() { this.timers.forEach(clearInterval); this.timers = []; return 'ok'; }
}

export const supabase: any = {
  from: (table: string) => new Query(table),
  rpc,
  functions,
  storage,
  auth,
  channel: (name: string) => new Channel(name),
  removeChannel: (c: Channel) => { c.unsubscribe(); return Promise.resolve('ok'); },
  removeAllChannels: () => Promise.resolve([]),
};
export type { Database };
