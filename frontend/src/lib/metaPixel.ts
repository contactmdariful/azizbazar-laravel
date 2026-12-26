/**
 * Meta (Facebook) Pixel + Conversions API client helper.
 *
 * Responsibilities:
 *  1. Dynamically load the Meta Pixel script
 *  2. Fire browser-side fbq events
 *  3. Forward the same event to the meta-capi edge function for server-side tracking
 *  4. Deduplication via shared event_id (crypto.randomUUID())
 *  5. Self-initializing: fetches config from DB if not yet set
 */

import { supabase } from '@/integrations/supabase/client';
import { deliverMetaCapi } from '@/lib/metaCapiTransport';
import { advertisingAllowed, matchingAllowed, readAdChoice } from '@/lib/adConsent';

// ---------------------------------------------------------------------------
// Canonical URL helper – uses production domain from config for Meta events
// ---------------------------------------------------------------------------

const DEFAULT_SITE_URL = 'https://azizbazar.com';

function getCanonicalUrl(): string {
  if (typeof window === 'undefined') return _config?.site_url || DEFAULT_SITE_URL;
  const siteUrl = _config?.site_url || DEFAULT_SITE_URL;
  const { pathname } = new URL(window.location.href);
  return `${siteUrl}${pathname}`;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const META_STANDARD_EVENTS = [
  'PageView',
  'ViewContent',
  'Search',
  'AddToCart',
  'AddToWishlist',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'CompleteRegistration',
  'Contact',
  'CustomizeProduct',
  'Donate',
  'FindLocation',
  'Schedule',
  'StartTrial',
  'SubmitApplication',
  'Subscribe',
] as const;

export type MetaStandardEvent = (typeof META_STANDARD_EVENTS)[number];

export interface MetaTrackingPublicConfig {
  pixel_id: string;
  browser_pixel_enabled: boolean;
  server_capi_enabled: boolean;
  debug_enabled: boolean;
  test_event_code?: string;
  site_url?: string;
  /** Additional Pixels (Settings → Meta → Additional Pixels) that get every browser event too. */
  extra_pixel_ids?: string[];
}

export interface TrackEventOptions {
  /** Internal order id – lets the server link the later Purchase to this visit */
  orderUuid?: string;
  /** Override event source URL */
  eventSourceUrl?: string;
  /** User data for server-side matching */
  userData?: {
    em?: string;
    ph?: string;
    external_id?: string;
    fbp?: string;
    fbc?: string;
    fn?: string;
    ln?: string;
    ct?: string;
    zp?: string;
    country?: string;
    st?: string;
  };
}

// ---------------------------------------------------------------------------
// Cookie helpers
// ---------------------------------------------------------------------------

function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match?.[2];
}

/**
 * Meta click id: the _fbc cookie is only set when the pixel script runs, so we
 * also build it ourselves from ?fbclid= and keep it for 90 days.
 */
const FBC_KEY = 'ab_fbc';
function captureFbclid(): void {
  if (typeof window === 'undefined' || !advertisingAllowed()) return;
  try {
    const id = new URLSearchParams(window.location.search).get('fbclid');
    if (id) localStorage.setItem(FBC_KEY, JSON.stringify({ v: `fb.1.${Date.now()}.${id}`, t: Date.now() }));
  } catch { /* ignore */ }
}
function getFbc(): string | undefined {
  const c = getCookie('_fbc');
  if (c) return c;
  try {
    const raw = localStorage.getItem(FBC_KEY);
    if (!raw) return undefined;
    const { v, t } = JSON.parse(raw);
    if (Date.now() - t > 90 * 864e5) return undefined;
    return v;
  } catch { return undefined; }
}

// ---------------------------------------------------------------------------
// Pixel loader
// ---------------------------------------------------------------------------

let pixelInitialized = false;
let hasBrowserMatching = false;

type Fbq = ((...args: any[]) => void) & { callMethod?: (...args: any[]) => void; queue: any[][]; push?: Fbq; loaded?: boolean; version?: string };

declare global {
  interface Window {
    fbq: Fbq;
    _fbq: Fbq;
  }
}

// Plain normalized values stay in memory only; Meta Pixel performs its own hashing.
const MATCH_FIELDS = ['em', 'ph', 'fn', 'ln', 'ct', 'country', 'external_id'] as const;

function normalizeMatch(key: string, value: string): string {
  let v = value.trim().toLowerCase();
  if (key === 'ph') {
    v = v.replace(/\D/g, '');
    if (v.startsWith('0') && v.length === 11) v = '88' + v; // BD local -> country code
  } else if (key === 'fn' || key === 'ln' || key === 'ct' || key === 'st') {
    v = v.replace(/[^\p{L}]/gu, '');
  } else if (key === 'zp') {
    v = v.replace(/\s/g, '');
  } else if (key === 'country') {
    v = v.slice(0, 2);
  }
  return v;
}

let extraPixelIds: string[] = [];

export function initMetaPixel(pixelId: string, advancedMatchingData?: Record<string, string>, extraIds: string[] = []): void {
  if (pixelInitialized || typeof window === 'undefined' || !advertisingAllowed()) return;

  const f = window;
  const b = document;
  const e = 'script';

  const n: Fbq = f.fbq || (f.fbq = Object.assign(function (...args: any[]) {
    n.callMethod ? n.callMethod.apply(n, args) : n.queue.push(args);
  }, { queue: [] as any[][] }));

  if (!f._fbq) f._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = '2.0';

  // Inject the SDK after the page has loaded and gone idle; fbq queues calls meanwhile,
  // so no events are lost while first paint stays free of third-party work.
  const inject = () => {
    if (b.querySelector('script[src="https://connect.facebook.net/en_US/fbevents.js"]')) return;
    const t = b.createElement(e) as HTMLScriptElement;
    t.async = true;
    t.src = 'https://connect.facebook.net/en_US/fbevents.js';
    b.head.appendChild(t);
  };
  const idle = (cb: () => void) =>
    'requestIdleCallback' in window
      ? (window as any).requestIdleCallback(cb, { timeout: 4000 })
      : setTimeout(cb, 2000);
  if (b.readyState === 'complete') idle(inject);
  else window.addEventListener('load', () => idle(inject), { once: true });

  window.fbq('set', 'autoConfig', false, pixelId);
  window.fbq('consent', 'grant');
  const matchData = matchingAllowed() ? advancedMatchingData || {} : {};
  window.fbq('init', pixelId, matchData, { agent: 'lovable' });
  // Every later fbq('track') goes to all initialised Pixels, with the same eventID, so each deduplicates on its own.
  extraPixelIds = extraIds.filter((id) => /^\d{5,30}$/.test(id) && id !== pixelId).slice(0, 5);
  for (const id of extraPixelIds) window.fbq('init', id, matchData, { agent: 'lovable' });
  hasBrowserMatching = Object.keys(matchData).length > 0;
  pixelInitialized = true;
}

/**
 * Apply matching only after explicit acceptance; never persist customer values.
 */
export async function updateAdvancedMatching(userData: TrackEventOptions['userData']): Promise<void> {
  if (!userData || typeof window === 'undefined' || !matchingAllowed()) return;
  const matchData: Record<string, string> = {};
  const src: Record<string, string | undefined> = { country: 'bd', ...(userData as Record<string, string | undefined>) };
  // A full name passed as fn becomes first name + last name (Meta matches each separately).
  const parts = String(src.fn || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) { src.fn = parts[0]; if (!src.ln) src.ln = parts[parts.length - 1]; }
  for (const key of MATCH_FIELDS) {
    const raw = src[key];
    if (!raw) continue;
    const norm = key === 'external_id' ? raw.trim() : normalizeMatch(key, raw);
    if (!norm) continue;
    matchData[key] = norm;
  }
  if (!Object.keys(matchData).length) return;
  if (window.fbq && _config?.pixel_id && matchingAllowed()) {
    window.fbq('init', _config.pixel_id, matchData, { agent: 'lovable' });
    for (const id of extraPixelIds) window.fbq('init', id, matchData, { agent: 'lovable' });
    hasBrowserMatching = true;
  }
}

if (typeof window !== 'undefined') {
  localStorage.removeItem('meta_adv_match');
  const applyChoice = () => {
    if (!advertisingAllowed() || (hasBrowserMatching && !matchingAllowed())) {
      window.fbq?.('consent', 'revoke');
      localStorage.removeItem('ab_fbc');
      for (const name of ['_fbp', '_fbc']) {
        document.cookie = `${name}=; Max-Age=0; path=/`;
        document.cookie = `${name}=; Max-Age=0; path=/; domain=.${window.location.hostname}`;
      }
      if (hasBrowserMatching) window.location.reload();
    } else if (advertisingAllowed()) {
      window.fbq?.('consent', 'grant');
    }
  };
  window.addEventListener('ad-consent-change', applyChoice);
  window.addEventListener('storage', applyChoice);
}

// ---------------------------------------------------------------------------
// Self-initializing config
// ---------------------------------------------------------------------------

let _config: MetaTrackingPublicConfig | null = null;
let _configFetchPromise: Promise<MetaTrackingPublicConfig | null> | null = null;

export function setMetaConfig(config: MetaTrackingPublicConfig | null): void {
  _config = config;
  // Clear any pending fetch since hook provided config
  _configFetchPromise = null;
}

/**
 * Ensures config is available. If not set by the hook yet,
 * fetches directly from Supabase (one-time, cached).
 */
async function ensureConfig(): Promise<MetaTrackingPublicConfig | null> {
  if (_config) return _config;

  // If already fetching, wait for that promise
  if (_configFetchPromise) return _configFetchPromise;

  _configFetchPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'meta_tracking_config')
        .maybeSingle();

      if (error || !data) return null;

      const raw = data.value as Record<string, any>;
      const config: MetaTrackingPublicConfig = {
        pixel_id: raw.pixel_id || '',
        browser_pixel_enabled: raw.browser_pixel_enabled ?? false,
        server_capi_enabled: raw.server_capi_enabled ?? false,
        debug_enabled: raw.debug_enabled ?? false,
        test_event_code: raw.test_event_code || '',
        site_url: raw.site_url || '',
      };

      _config = config;

      // Initialize pixel if needed
      if (config.browser_pixel_enabled && config.pixel_id) {
        initMetaPixel(config.pixel_id);
      }

      return config;
    } catch {
      return null;
    }
  })();

  return _configFetchPromise;
}

// ---------------------------------------------------------------------------
// Wait for fbq to be ready (script loads async)
// ---------------------------------------------------------------------------

async function waitForFbq(timeoutMs = 3000): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.fbq) return true;

  return new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      if (window.fbq) {
        resolve(true);
      } else if (Date.now() - start > timeoutMs) {
        resolve(false);
      } else {
        setTimeout(check, 50);
      }
    };
    check();
  });
}

// ---------------------------------------------------------------------------
// Core tracking function
// ---------------------------------------------------------------------------

export async function trackMetaEvent(
  eventName: string,
  customData?: Record<string, any>,
  options?: TrackEventOptions,
): Promise<void> {
  // Self-initialize if config not yet set by the hook
  const config = await ensureConfig();
  if (!config) return;

  const { pixel_id, browser_pixel_enabled, server_capi_enabled, debug_enabled } = config;

  if (!pixel_id) return;
  if (!browser_pixel_enabled && !server_capi_enabled) return;
  if (!advertisingAllowed()) return;
  captureFbclid();

  const eventId = crypto.randomUUID();
  const source = new URL(options?.eventSourceUrl || getCanonicalUrl());
  const eventSourceUrl = `${source.origin}${source.pathname}`;
  const fbp = options?.userData?.fbp || getCookie('_fbp');
  const fbc = options?.userData?.fbc || getFbc();

  const isStandard = (META_STANDARD_EVENTS as readonly string[]).includes(eventName);

  // Check consent for browser pixel
  const hasConsent = advertisingAllowed();

  // 1. Browser Pixel
  if (browser_pixel_enabled && hasConsent && typeof window !== 'undefined') {
    // Ensure pixel script is loaded
    if (!pixelInitialized && pixel_id) {
      initMetaPixel(pixel_id);
    }

    const fbqReady = await waitForFbq();
    if (fbqReady && window.fbq) {
      try {
        if (options?.userData) await updateAdvancedMatching(options.userData);
        if (!advertisingAllowed()) return;
        if (isStandard) {
          window.fbq('track', eventName, customData || {}, { eventID: eventId });
        } else {
          window.fbq('trackCustom', eventName, customData || {}, { eventID: eventId });
        }
        if (debug_enabled) {
          console.log(`[Meta Pixel] Browser event: ${eventName}`, { eventId, customData });
        }
      } catch (err) {
        if (debug_enabled) console.error('[Meta Pixel] Browser event error:', err);
      }
    } else if (debug_enabled) {
      console.warn('[Meta Pixel] fbq not available, browser event skipped:', eventName);
    }
  }

  // 2. Server CAPI (fire-and-forget) – respects the same consent choice
  if (server_capi_enabled && hasConsent) {
    const match = matchingAllowed() ? options?.userData : undefined;
    const payload = {
      consent_choice_id: readAdChoice()?.id,
      event_name: eventName,
      event_id: eventId,
      event_source_url: eventSourceUrl,
      event_time: Math.floor(Date.now() / 1000),
      client_user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      user_data: {
        fbp,
        fbc,
        em: match?.em,
        ph: match?.ph,
        external_id: match?.external_id,
        fn: match?.fn,
        ln: match?.ln,
        ct: match?.ct,
        country: match?.country || (match ? 'bd' : undefined),
      },
      custom_data: customData || {},
    };
    if (options?.orderUuid) (payload.custom_data as Record<string, any>).order_uuid = options.orderUuid;

    void deliverMetaCapi(payload, () => advertisingAllowed() && (!match || matchingAllowed()))
      .then(() => {
        if (debug_enabled) {
          console.log(`[Meta CAPI] Accepted server event: ${eventName}`, { eventId });
        }
      })
      .catch((err) => {
        if (debug_enabled) console.error('[Meta CAPI] Server event error:', err);
      });
  }
}

/**
 * Fired when a customer submits an order. The real Purchase event is sent from the
 * server only after an admin confirms the order (deduped by order id).
 */
export function trackOrderPlaced(
  orderId: string | undefined,
  customData: Record<string, any>,
  options?: TrackEventOptions,
): Promise<void> {
  void trackBrowserPurchase(orderId, customData, options);
  return trackMetaEvent('OrderPlaced', customData, { ...options, orderUuid: orderId });
}

/** Purchase event ID shared by browser and server so Meta merges them. */
export const purchaseEventId = (orderId: string) => `purchase-${orderId}`;

/**
 * Browser half of Purchase. The server sends the same event name + ID after the
 * order is confirmed; Meta deduplicates them into one purchase.
 */
async function trackBrowserPurchase(orderId: string | undefined, customData: Record<string, any>, options?: TrackEventOptions) {
  if (!orderId || typeof window === 'undefined') return;
  const config = await ensureConfig();
  if (!config?.pixel_id || !config.browser_pixel_enabled || !advertisingAllowed()) return;
  if (!pixelInitialized) initMetaPixel(config.pixel_id);
  if (!(await waitForFbq())) return;
  if (options?.userData) await updateAdvancedMatching(options.userData);
  if (!advertisingAllowed()) return;
  const { order_id: _o, ...rest } = customData || {};
  window.fbq('track', 'Purchase', { ...rest, value: Number(customData?.value) || 0, currency: customData?.currency || 'BDT' }, { eventID: purchaseEventId(orderId) });
}

// Capture the ad click ID on first load, before any event fires.
if (typeof window !== 'undefined') {
  captureFbclid();
  window.addEventListener('ad-consent-change', captureFbclid);
}

/** 8801XXXXXXXXX from a Bangladeshi number typed any common way. */
export function normalizeBdPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return '880' + digits.slice(1);
  if (digits.startsWith('1')) return '880' + digits;
  return digits;
}
