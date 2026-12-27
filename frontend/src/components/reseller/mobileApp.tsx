import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Smartphone, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export interface AppRelease { version: string; apk: string; size?: number }

/** The published Android app, or null while none is published (the manifest file does not exist). */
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
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** Bottom pop-up on the reseller dashboard: "download the app". Closing it hides it for a week. */
export function AppDownloadPrompt() {
  const { data: release } = useAppRelease();
  const [hidden, setHidden] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < DISMISS_DAYS * 86400_000; } catch { return false; }
  });
  if (!release || hidden || isIos()) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ } };
  return (
    <div role="dialog" aria-label="Download the AB Reseller app" className="fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[#E8EAF0] bg-white p-3 shadow-[0_14px_40px_rgba(15,23,42,0.22)] md:bottom-5 md:left-auto md:right-5">
      <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0A55E0] text-white"><Smartphone className="h-6 w-6" /></span>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">AB Reseller app</p><p className="text-xs text-slate-500">রিসেলার অ্যাপ ডাউনলোড করুন</p></div>
      <Button asChild size="sm" className="rounded-full bg-orange-500 font-bold text-[#0B1120] hover:bg-orange-400"><a href={release.apk} download onClick={close}><Download className="mr-1 h-4 w-4" />Download</a></Button>
      <button type="button" aria-label="Close" onClick={close} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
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
        {!resellerId && release && <Button asChild variant="outline" className="w-full"><a href={release.apk} download><Download className="mr-2 h-4 w-4" />Download AB Reseller v{release.version} (Android)</a></Button>}
      </CardContent>
    </Card>
  );
}
