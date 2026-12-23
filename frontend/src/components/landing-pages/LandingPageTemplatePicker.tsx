import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';

export interface LpTemplatePreview { background: string; color: string; eyebrow: string; heading: string; subheading: string }
export interface LpTemplate { id: string; slug: string; name: string; category: string; swatch_color: string; preview?: LpTemplatePreview }

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * Template grid shown when starting a new landing page. Picking a template calls
 * `create_from_template`, which deep-copies the template's block tree onto a brand-new page row
 * (never a reference to the template) — the result opens directly in the real builder, fully
 * editable block-by-block from the first click.
 */
export function LandingPageTemplatePicker({ onCreated }: { onCreated: (pageId: string) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['landing-page-templates'], queryFn: () => fn('templates_list') });
  const [picking, setPicking] = useState<LpTemplate | null>(null);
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
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">একটি টেমপ্লেট বেছে নিন, অথবা খালি পেজ থেকে শুরু করুন</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={createFromBlank}>খালি পেজ</Button>
      </div>
      {isLoading ? (
        <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {(data?.templates || []).map((t: LpTemplate) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setPicking(t); setTitle(t.name); }}
              className="flex flex-col items-start gap-2 rounded-lg border p-3 text-left transition hover:border-primary hover:shadow-sm"
            >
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
              <div>
                <p className="text-sm font-medium leading-tight">{t.name}</p>
                <p className="text-xs text-muted-foreground">{t.category}</p>
              </div>
            </button>
          ))}
          {!isLoading && !data?.templates?.length && (
            <p className="col-span-full p-4 text-center text-sm text-muted-foreground">এখনো কোনো টেমপ্লেট নেই।</p>
          )}
        </div>
      )}
    </div>
  );
}
