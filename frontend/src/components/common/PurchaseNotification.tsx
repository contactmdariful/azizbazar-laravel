import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { X, ShoppingBag } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { isTargetedPath, pickNext, relativeTimeBn, type NoticeConfig, type PurchaseNotice } from '@/lib/purchaseNotifications';

type Feed = { enabled: boolean; mode?: 'real' | 'demo' | 'mixed'; config?: NoticeConfig; items?: PurchaseNotice[] };
const SESSION_KEY = 'pn_session_v1';

const readSession = (): { shown: string[]; closed: boolean } => {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || '') ?? { shown: [], closed: false }; } catch { return { shown: [], closed: false }; }
};
const writeSession = (v: { shown: string[]; closed: boolean }) => { try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(v)); } catch { /* ignore */ } };

/** Floating, privacy-safe recent-purchase card. Renders nothing unless enabled by staff. */
const PurchaseNotification = () => {
  const { pathname } = useLocation();
  const { data } = useQuery({
    queryKey: ['purchase-notifications'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_purchase_notifications' as never);
      if (error) throw error;
      return data as unknown as Feed;
    },
    staleTime: 60_000,
    refetchInterval: 120_000, // picks up "disabled" quickly without page refresh
    retry: 1,
  });
  const [current, setCurrent] = useState<PurchaseNotice | null>(null);
  const [visible, setVisible] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const enabled = !!data?.enabled && !!data.config && !!data.items?.length;
  const allowed = enabled && isTargetedPath(pathname, data!.config!.pages ?? []);

  useEffect(() => {
    const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
    clear();
    if (!allowed) { setVisible(false); return clear; }
    const cfg = data!.config!;
    const items = data!.items!;

    const showOne = () => {
      const s = readSession();
      if (s.closed || s.shown.length >= cfg.max) return;
      // Never stack on top of the advertising-consent banner.
      if (document.querySelector('[aria-label="Advertising privacy choices"]')) {
        timers.current.push(setTimeout(showOne, cfg.interval * 1000));
        return;
      }
      const next = pickNext(items, s.shown);
      if (!next) return;
      writeSession({ ...s, shown: [...s.shown, next.key] });
      setImgOk(true); setCurrent(next); setVisible(true);
      timers.current.push(setTimeout(() => setVisible(false), cfg.display * 1000));
      timers.current.push(setTimeout(showOne, (cfg.display + cfg.interval) * 1000));
    };
    timers.current.push(setTimeout(showOne, cfg.delay * 1000));
    return clear;
  }, [allowed, data]);

  if (!allowed || !current) return null;
  const close = () => { setVisible(false); writeSession({ ...readSession(), closed: true }); timers.current.forEach(clearTimeout); };
  const time = current.demo ? null : relativeTimeBn(current.purchased_at);
  const left = data!.config!.position !== 'bottom-right';
  const productPage = pathname.startsWith('/product/');

  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      className={cn(
        'notify-above-bar fixed z-30 w-[min(15.5rem,calc(100vw-6rem))] md:w-80 rounded-xl border border-border bg-card text-card-foreground shadow-lg',
        'transition-all duration-300 motion-reduce:transition-none',
        productPage ? 'bottom-[12rem]' : 'bottom-[5.5rem]', 'md:bottom-24',
        left ? 'left-3 md:left-6' : 'right-3 md:right-24',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0 motion-reduce:translate-y-0',
      )}
    >
      <div className="flex items-center gap-2 p-1.5 pr-7 md:gap-3 md:p-2.5 md:pr-8">
        <Link to={`/product/${current.slug}`} className="shrink-0" tabIndex={visible ? 0 : -1}>
          {current.image && imgOk ? (
            <img src={current.image} alt="" width={56} height={56} loading="lazy" onError={() => setImgOk(false)} className="h-11 w-11 rounded-lg object-cover bg-muted md:h-14 md:w-14" />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-muted md:h-14 md:w-14"><ShoppingBag className="h-5 w-5 text-muted-foreground" /></span>
          )}
        </Link>
        <div className="min-w-0 text-xs leading-snug md:text-sm">
          {current.demo ? (
            <p className="font-medium text-muted-foreground">🔥 জনপ্রিয় পণ্য</p>
          ) : (
            <p className="truncate">
              <span className="font-medium">{current.buyer}</span>
              {current.location && <span className="text-muted-foreground"> · {current.location}</span>}
              <span className="text-muted-foreground"> কিনেছেন</span>
            </p>
          )}
          <Link to={`/product/${current.slug}`} tabIndex={visible ? 0 : -1} className="block truncate font-semibold text-primary hover:underline">{current.product_name}</Link>
          {current.demo ? <p className="text-[11px] text-muted-foreground">এখনই দেখুন →</p> : time && <p className="text-[11px] text-muted-foreground">✓ যাচাইকৃত অর্ডার · {time}</p>}
        </div>
      </div>
      <button type="button" onClick={close} aria-label="নোটিফিকেশন বন্ধ করুন" tabIndex={visible ? 0 : -1}
        className="absolute right-1.5 top-1.5 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default PurchaseNotification;
