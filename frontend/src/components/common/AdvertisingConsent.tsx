import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { AD_NOTICE, readAdChoice, regionNeedsConsent, resolveAdRegion, saveAdChoice } from '@/lib/adConsent';

export default function AdvertisingConsent() {
  const [open, setOpen] = useState(false);
  const [region, setRegion] = useState('XX');
  const [advertising, setAdvertising] = useState(false);
  const [matching, setMatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const show = () => { const c = readAdChoice(); setAdvertising(c?.advertising ?? false); setMatching(c?.matching ?? false); setOpen(true); };
    window.addEventListener('open-cookie-settings', show);
    void resolveAdRegion().then(async r => {
      if (!active) return;
      setRegion(r);
      const c = readAdChoice();
      if (c) return;
      if (regionNeedsConsent(r)) setOpen(true);
      else { try { await saveAdChoice(true, false, r); } catch { if (active) setOpen(true); } }
    });
    return () => { active = false; window.removeEventListener('open-cookie-settings', show); };
  }, []);
  const save = async (ads: boolean, match: boolean) => {
    setBusy(true); setError('');
    try { await saveAdChoice(ads, match, region); setOpen(false); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  if (!open) return null;
  return <section aria-label="Advertising privacy choices" className="fixed inset-x-0 bottom-0 z-[110] border-t border-border bg-background p-4 shadow-lg max-h-[85vh] overflow-y-auto">
    <div className="mx-auto max-w-3xl space-y-3">
      <h2 className="text-lg font-semibold">Your advertising privacy choices</h2>
      <p className="text-sm text-muted-foreground">{AD_NOTICE}</p>
      <label className="flex items-start gap-3 text-sm"><Checkbox checked={advertising} onCheckedChange={v => { setAdvertising(v === true); if (v !== true) setMatching(false); }} />Allow advertising measurement and optimization</label>
      <label className="flex items-start gap-3 text-sm"><Checkbox checked={matching} disabled={!advertising} onCheckedChange={v => setMatching(v === true)} />Also allow customer details for Meta matching</label>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void save(false, false)}>Reject advertising</Button>
        <Button variant="outline" disabled={busy} onClick={() => void save(true, false)}>Accept measurement only</Button>
        <Button disabled={busy} onClick={() => void save(advertising, matching)}>Save choices</Button>
        <Button variant="ghost" asChild><Link to="/page/privacy-policy">Privacy policy</Link></Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  </section>;
}