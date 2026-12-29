// Aziz Bazar Reseller API v1 — single-file Node.js client (Node 18+, built-in fetch).
// Docs: https://azizbazar.com/developers · Keep your API key on the server, never in browser code.
//
//   import { AzizBazarApi } from './azizbazar-api.mjs';
//   const az = new AzizBazarApi(process.env.AZB_KEY);
//   const quote = await az.previewOrder(body);   // money + problems, nothing is placed
//   const order = await az.sendOrder(body);      // safe to retry: same external_id never creates a second order
//   AzizBazarApi.verifyWebhook(req.headers['x-azizbazar-signature'], rawBody, 'whsec_…');
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

export class AzizBazarApiError extends Error {
  constructor(message, code, status, details = {}) { super(message); this.code = code; this.status = status; this.details = details; }
}

export class AzizBazarApi {
  constructor(apiKey, base = 'https://azizbazar.com/api/reseller/v1') { this.key = apiKey; this.base = base.replace(/\/$/, ''); }

  me() { return this.request('GET', '/me'); }
  products(query = {}) { return this.request('GET', '/products', { query }); }
  product(id) { return this.request('GET', `/products/${encodeURIComponent(id)}`); }
  inventory(ids) { return this.request('GET', '/inventory', { query: { ids: ids.join(',') } }); }
  /** For parcels you booked with your own courier: in_transit, out_for_delivery, hold, delivered, return_in_transit, returned. */
  courierStatus(ref, status) { return this.request('POST', `/orders/${encodeURIComponent(ref)}/courier-status`, { body: { status } }); }
  previewOrder(body) { return this.request('POST', '/orders/preview', { body }); }
  customerRisk(phone) { return this.request('GET', '/customers/risk', { query: { phone } }); }
  order(ref) { return this.request('GET', `/orders/${encodeURIComponent(ref)}`); }
  cancelOrder(ref, reason = '') { return this.request('POST', `/orders/${encodeURIComponent(ref)}/cancel`, { body: { reason } }); }
  addNote(ref, text, forWho = 'team') { return this.request('POST', `/orders/${encodeURIComponent(ref)}/notes`, { body: { text, for: forWho } }); }

  /** Send an order. Retries a lost answer safely (external_id / Idempotency-Key). */
  async sendOrder(body) {
    const key = (body.external_id ? `ext-${body.external_id}` : randomBytes(12).toString('hex')).slice(0, 120);
    try { return await this.request('POST', '/orders', { body, headers: { 'Idempotency-Key': key } }); }
    catch (e) {
      if (e.code === 'network_error' && body.external_id) return this.order(`ext:${body.external_id}`);
      throw e;
    }
  }

  async request(method, path, { query, body, headers = {} } = {}) {
    const url = this.base + path + (query && Object.keys(query).length ? `?${new URLSearchParams(query)}` : '');
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try {
        res = await fetch(url, { method, headers: { Authorization: `Bearer ${this.key}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
      } catch (e) {
        if (method === 'GET' && attempt < 2) { await new Promise((r) => setTimeout(r, 1000 * (1 + attempt))); continue; }
        throw new AzizBazarApiError(`Could not reach Aziz Bazar: ${e.message}`, 'network_error', 0);
      }
      if ((res.status === 429 || (method === 'GET' && [502, 503, 504].includes(res.status))) && attempt < 2) {
        const wait = Number(res.headers.get('retry-after')) || 2 + 2 * attempt;
        await new Promise((r) => setTimeout(r, Math.min(10, Math.max(1, wait)) * 1000)); continue;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) { const e = json?.error ?? {}; throw new AzizBazarApiError(e.message ?? `HTTP ${res.status}`, e.code ?? `http_${res.status}`, res.status, e.details ?? {}); }
      return json;
    }
  }

  /** Check X-AzizBazar-Signature (t=<unix>,v1=<hex>) on a webhook. Pass the RAW request body. */
  static verifyWebhook(header, rawBody, secret, toleranceSec = 600) {
    const p = Object.fromEntries(String(header || '').split(',').map((kv) => kv.trim().split('=', 2)).filter((x) => x.length === 2));
    if (!p.t || !p.v1 || Math.abs(Date.now() / 1000 - Number(p.t)) > toleranceSec) return false;
    const want = createHmac('sha256', secret).update(`${p.t}.${rawBody}`).digest('hex');
    return want.length === p.v1.length && timingSafeEqual(Buffer.from(want), Buffer.from(p.v1));
  }
}
