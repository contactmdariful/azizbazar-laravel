import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Apple, Download, Loader2, Smartphone, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export interface AppRelease { version: string; apk: string; size?: number; ios?: string }

/** The published phone app, or null while none is published (the manifest file does not exist). */
export function useAppRelease() {
  return useQuery<AppRelease | null>({
    queryKey: ['ab-reseller-release'], staleTime: 10 * 60_000, retry: false,
    queryFn: async () => {
      try {
        const res = await fetch('/downloads/ab-reseller.json', { cache: 'no-store' });
        const j = res.ok ? await res.json() : null;
        return j && typeof j.version === 'string' && typeof j.apk === 'string' && j.apk.startsWith('/downloads/') ? j : null;
      } catch { return null; }
    },
  });
}

const DISMISS_KEY = 'ab-reseller-app-prompt';
const DISMISS_DAYS = 7;

/** While the iPhone steps are open, "Add to Home Screen" saves the reseller panel, not the shop. */
function useResellerHomeScreen(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const changes: [string, string, string][] = [
      ['link[rel="apple-touch-icon"]', 'href', '/reseller-icon.png'],
      ['meta[name="apple-mobile-web-app-title"]', 'content', 'AB Reseller'],
    ];
    const undo = changes.map(([selector, attr, value]) => {
      const el = document.head.querySelector(selector);
      const before = el?.getAttribute(attr);
      el?.setAttribute(attr, value);
      return () => { if (before) el?.setAttribute(attr, before); };
    });
    // The shop itself has no web app manifest (no "Install app" prompt); only these steps add one.
    const added = ([['link', { rel: 'manifest', href: '/reseller.webmanifest' }], ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }]] as const)
      .map(([tag, attrs]) => {
        const el = document.createElement(tag);
        Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
        return document.head.appendChild(el);
      });
    return () => { undo.forEach((restore) => restore()); added.forEach((el) => el.remove()); };
  }, [active]);
}

/**
 * One button per kind of phone. Android installs the APK. An iPhone app file cannot be installed
 * from a website, so until there is an App Store link the reseller panel goes on the Home Screen.
 */
export function AppDownloadButtons({ release, onDownload }: { release: AppRelease; onDownload?: () => void }) {
  const [steps, setSteps] = useState(false);
  useResellerHomeScreen(steps);
  const iosLink = release.ios?.startsWith('https://') ? release.ios : null;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button asChild className="h-11 rounded-xl font-bold">
          <a href={release.apk} download onClick={onDownload}><Download className="mr-1.5 h-4 w-4" />Android Download</a>
        </Button>
        {iosLink ? (
          <Button asChild variant="outline" className="h-11 rounded-xl font-bold">
            <a href={iosLink} target="_blank" rel="noreferrer" onClick={onDownload}><Apple className="mr-1.5 h-4 w-4" />iPhone Download</a>
          </Button>
        ) : (
          <Button type="button" variant="outline" className="h-11 rounded-xl font-bold" aria-expanded={steps} onClick={() => setSteps((v) => !v)}>
            <Apple className="mr-1.5 h-4 w-4" />iPhone
          </Button>
        )}
      </div>
      {steps && !iosLink && (
        <div className="rounded-xl border bg-muted/40 p-3 text-left text-sm">
          <p className="font-bold">iPhone-এ যোগ করার নিয়ম</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Safari ব্রাউজারে এই রিসেলার প্যানেল খুলুন</li>
            <li>নিচের <b>Share</b> বোতামে চাপ দিন</li>
            <li><b>Add to Home Screen</b> বেছে নিন, তারপর <b>Add</b></li>
          </ol>
          <p className="mt-1.5 text-xs text-muted-foreground">হোম স্ক্রিনে AB Reseller আইকন আসবে, অ্যাপের মতো খুলবে।</p>
        </div>
      )}
    </div>
  );
}

/** Bottom pop-up on the reseller dashboard: "download the app". Closing it hides it for a week. */
export function AppDownloadPrompt() {
  const { data: release } = useAppRelease();
  const [hidden, setHidden] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < DISMISS_DAYS * 86400_000; } catch { return false; }
  });
  if (!release || hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ } };
  return (
    <div role="dialog" aria-label="Download the AB Reseller app" className="fixed inset-x-3 bottom-24 z-40 mx-auto max-h-[70vh] max-w-md space-y-3 overflow-y-auto rounded-2xl border border-[#E8EAF0] bg-white p-3 shadow-[0_14px_40px_rgba(15,23,42,0.22)] md:bottom-5 md:left-auto md:right-5 md:w-96">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0A55E0] text-white"><Smartphone className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">AB Reseller app</p><p className="text-xs text-slate-500">আপনার ফোন অনুযায়ী বেছে নিন</p></div>
        <button type="button" aria-label="Close" onClick={close} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
      </div>
      <AppDownloadButtons release={release} onDownload={close} />
    </div>
  );
}

interface Device { id: string; name: string; platform: string; app_version: string | null; has_pin: boolean; last_used_at: string | null }

async function call(body: Record<string, unknown>): Promise<Device[]> {
  const { data, error } = await (supabase as any).functions.invoke('reseller-app', { body });
  if (error || data?.error) throw new Error(data?.error || error?.message || 'Request failed');
  return data.devices ?? [];
}

/**
 * Phones signed in to the AB Reseller app. Resellers see their own on the Account page;
 * staff pass a resellerId to manage someone else's.
 */
export function AppDevices({ resellerId }: { resellerId?: string }) {
  const qc = useQueryClient();
  const key = ['reseller-app-devices', resellerId ?? 'me'];
  const who = resellerId ? { reseller_id: resellerId } : {};
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => call({ action: 'devices', ...who }) });
  const { data: release } = useAppRelease();
  const [busy, setBusy] = useState('');
  useEffect(() => setBusy(''), [resellerId]);
  const act = async (action: 'reset_pin' | 'remove', d: Device) => {
    const question = action === 'reset_pin'
      ? `Reset the PIN on "${d.name}"? The app will ask for the password and a new PIN.`
      : `Log out "${d.name}"? The app on that phone will need the password again.`;
    if (!window.confirm(question)) return;
    setBusy(d.id + action);
    try {
      qc.setQueryData(key, await call({ action, device_id: d.id, ...who }));
      toast.success(action === 'reset_pin' ? 'PIN reset' : 'Phone logged out');
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Smartphone className="h-4 w-4 text-primary" />Mobile app</CardTitle>
        <CardDescription>Phones signed in to AB Reseller. Forgot the app PIN? Reset it here.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && data.length === 0 && <p className="text-sm text-muted-foreground">No phone is signed in yet.</p>}
        {data?.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{d.name}</p>
              <p className="text-xs text-muted-foreground">
                {d.has_pin ? 'PIN set' : 'PIN not set'}{d.app_version ? ` · v${d.app_version}` : ''}{d.last_used_at ? ` · Last used ${new Date(d.last_used_at).toLocaleString()}` : ''}
              </p>
            </div>
            <div className="flex gap-2">
              {d.has_pin && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act('reset_pin', d)}>Reset PIN</Button>}
              <Button size="sm" variant="outline" className="text-destructive" disabled={!!busy} onClick={() => act('remove', d)}>Log out phone</Button>
            </div>
          </div>
        ))}
        {!resellerId && release && <AppDownloadButtons release={release} />}
      </CardContent>
    </Card>
  );
}
