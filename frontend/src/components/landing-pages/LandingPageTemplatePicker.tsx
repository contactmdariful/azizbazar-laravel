import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Sparkles, Smartphone, Monitor, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DevicePreviewFrame } from './DevicePreviewFrame';
import { LandingPageRenderer } from './LandingPageRenderer';

export interface LpTemplatePreview { background: string; color: string; eyebrow: string; heading: string; subheading: string }
export interface LpTemplate { id: string; slug: string; name: string; category: string; swatch_color: string; preview?: LpTemplatePreview }

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

async function aiFn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-ai', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * "Generate with AI" — the New Page screen's third starting point alongside a blank page and a
 * template. Only shown to staff with the AI builder switched on (an admin configures that in
 * Landing Pages → AI Builder Settings); otherwise a short line points there instead of a dead button.
 */
function AiStart({ onCreated }: { onCreated: (pageId: string) => void }) {
  const { data: status } = useQuery({ queryKey: ['landing-ai-status'], queryFn: () => aiFn('status').then((r) => r.status), retry: false });
  const [open, setOpen] = useState(false);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!status) { return null; } // not staff, or the call failed silently — no AI option shown
  if (!status.enabled) {
    return (
      <p className="text-xs text-muted-foreground">
        AI দিয়ে পেজ তৈরি করতে চান? <Link to="/admin/landing-pages/ai-settings" className="underline">AI Builder Settings</Link>-এ গিয়ে প্রথমে একটি API key যোগ করুন।
      </p>
    );
  }

  const generate = async () => {
    if (!brief.trim()) { return; }
    setBusy(true); setErr(null);
    try {
      const r = await aiFn('generate', { brief: brief.trim() });
      const created = await fn('create', { title: r.title, tree: r.tree });
      onCreated(created.page.id);
    } catch (e: any) {
      setErr(e?.message || 'AI দিয়ে পেজ তৈরি করা যায়নি');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(true)}><Sparkles className="mr-1 h-3.5 w-3.5" />AI দিয়ে তৈরি করুন</Button>;
  }
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-medium">পেজটি কী নিয়ে, অফার কী, কাদের জন্য — সংক্ষেপে লিখুন</p>
      <Textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="যেমন: মশা তাড়ানোর স্প্রে, বর্ষার অফার, পরিবারের জন্য নিরাপদ" />
      {err && <p className="text-xs text-destructive">{err}</p>}
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !brief.trim()} onClick={generate}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'তৈরি করুন'}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>বাতিল</Button>
      </div>
      <p className="text-xs text-muted-foreground">তৈরির পর বিল্ডারে প্রতিটি অংশ সম্পূর্ণ এডিট করা যাবে।</p>
    </div>
  );
}

/**
 * Full-screen "Preview" modal for a template — matches Zabely's Templates experience: a
 * Desktop/Mobile toggle at the top and the entire real rendered template scrollable below, with a
 * "Use this template" button right in the modal (so deciding and starting don't need two screens).
 */
export function TemplatePreviewModal({ template, onClose, onUse }: { template: LpTemplate; onClose: () => void; onUse: (t: LpTemplate) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['landing-page-template-tree', template.id], queryFn: () => fn('template_get', { id: template.id }).then((r) => r.template.tree) });
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-6" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-3xl flex-col rounded-lg bg-background shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 border-b p-3">
          <p className="text-sm font-semibold">Preview</p>
          <div className="flex gap-1 rounded-md border p-0.5">
            <Button size="sm" variant={device === 'desktop' ? 'default' : 'ghost'} className="h-7 px-2" onClick={() => setDevice('desktop')}><Monitor className="mr-1 h-3.5 w-3.5" />Desktop</Button>
            <Button size="sm" variant={device === 'mobile' ? 'default' : 'ghost'} className="h-7 px-2" onClick={() => setDevice('mobile')}><Smartphone className="mr-1 h-3.5 w-3.5" />Mobile</Button>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => onUse(template)}>Use this template</Button>
            <button type="button" onClick={onClose} aria-label="Close"><X className="h-5 w-5 text-muted-foreground" /></button>
          </div>
        </div>
        <div className="overflow-auto p-4">
          {isLoading ? (
            <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : (
            <DevicePreviewFrame width={device === 'mobile' ? 390 : 860} height={device === 'mobile' ? 700 : 560}>
              <LandingPageRenderer tree={data || []} products={[]} comboPrice={null} slug="preview" />
            </DevicePreviewFrame>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Template grid shown when starting a new landing page. Picking a template calls
 * `create_from_template`, which deep-copies the template's block tree onto a brand-new page row
 * (never a reference to the template) — the result opens directly in the real builder, fully
 * editable block-by-block from the first click.
 */
export function LandingPageTemplatePicker({ onCreated, showAiStart }: { onCreated: (pageId: string) => void; showAiStart?: boolean }) {
  const { data, isLoading } = useQuery({ queryKey: ['landing-page-templates'], queryFn: () => fn('templates_list') });
  const [picking, setPicking] = useState<LpTemplate | null>(null);
  const [previewing, setPreviewing] = useState<LpTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const createFromBlank = async () => {
    setBusy(true);
    try {
      const r = await fn('create', { title: 'নতুন ল্যান্ডিং পেজ' });
      onCreated(r.page.id);
    } catch (e: any) { alert(e?.message || 'Could not create'); } finally { setBusy(false); }
  };

  const createFromTemplate = async () => {
    if (!picking) return;
    setBusy(true);
    try {
      const r = await fn('create_from_template', { template_id: picking.id, title: title.trim() || picking.name });
      onCreated(r.page.id);
    } catch (e: any) { alert(e?.message || 'Could not create'); } finally { setBusy(false); }
  };

  if (picking) {
    return (
      <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm text-muted-foreground">টেমপ্লেট: <span className="font-medium text-foreground">{picking.name}</span> — এটি শুধু একটি শুরুর পয়েন্ট, তৈরির পর বিল্ডারে গিয়ে প্রতিটি সেকশন সম্পূর্ণ এডিট করা যাবে।</p>
        <Input placeholder="পেজের শিরোনাম" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex gap-2">
          <Button disabled={busy} onClick={createFromTemplate}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'তৈরি করুন'}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setPicking(null)}>ফিরে যান</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">একটি টেমপ্লেট বেছে নিন, অথবা খালি পেজ থেকে শুরু করুন</p>
        <div className="flex items-center gap-2">
          {showAiStart && <AiStart onCreated={onCreated} />}
          <Button size="sm" variant="outline" disabled={busy} onClick={createFromBlank}>খালি পেজ</Button>
        </div>
      </div>
      {isLoading ? (
        <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {(data?.templates || []).map((t: LpTemplate) => (
            <div key={t.id} className="flex flex-col items-start gap-2 rounded-lg border p-3 text-left transition hover:border-primary hover:shadow-sm">
              <button type="button" onClick={() => { setPicking(t); setTitle(t.name); }} className="w-full text-left">
                <div
                  className="flex h-28 w-full flex-col items-start justify-center gap-0.5 overflow-hidden rounded px-3 py-2"
                  style={{ background: t.preview?.background || t.swatch_color, color: t.preview?.color || '#fff' }}
                >
                  {t.preview?.eyebrow && (
                    <span className="text-[9px] font-semibold uppercase tracking-wide opacity-80">{t.preview.eyebrow}</span>
                  )}
                  <span className="line-clamp-2 text-xs font-bold leading-tight">{t.preview?.heading || t.name}</span>
                  {t.preview?.subheading && (
                    <span className="line-clamp-1 text-[10px] opacity-85">{t.preview.subheading}</span>
                  )}
                </div>
                <div className="mt-2">
                  <p className="text-sm font-medium leading-tight">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{t.category}</p>
                </div>
              </button>
              <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => setPreviewing(t)}>Preview</Button>
            </div>
          ))}
          {!isLoading && !data?.templates?.length && (
            <p className="col-span-full p-4 text-center text-sm text-muted-foreground">এখনো কোনো টেমপ্লেট নেই।</p>
          )}
        </div>
      )}
      {previewing && (
        <TemplatePreviewModal
          template={previewing}
          onClose={() => setPreviewing(null)}
          onUse={(t) => { setPreviewing(null); setPicking(t); setTitle(t.name); }}
        />
      )}
    </div>
  );
}
