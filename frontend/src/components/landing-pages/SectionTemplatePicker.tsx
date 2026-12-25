// Template grid shown when starting a new Section-model (builder2, the default editor) page --
// the v2 counterpart of LandingPageTemplatePicker.tsx (v1's `templates_list`/`create_from_template`
// backend flow). Unlike v1, this catalog is static client-side data (sectionTemplates.ts), matching
// Zabely's own `LandingTemplates.tsx` architecture exactly -- no backend round-trip is needed to list
// or pick one, so "Use" hands the freshly-built SectionPageContent straight back to the caller, which
// creates the page via the existing `create` action (mode: 'builder2').
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Monitor, Plus, Smartphone, X } from 'lucide-react';
import { ScaledSectionPreview, MOCK_SECTION_PRODUCT } from './ScaledSectionPreview';
import { SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE, contentFromSectionTemplate, sectionTemplatePreview, type SectionTemplate } from './sectionTemplates';
import SectionPageRenderer from './SectionPageRenderer';
import type { SectionPageContent } from './sectionModel';

// Same product list the in-editor "Products" panel (SectionPageBuilderPage) already fetches --
// reused here so a product can be attached up front at creation time, matching Zabely's single
// "New landing page" dialog (name + product + template all on one screen) instead of only being
// offered after opening the builder.
function useLpProductCatalog() {
  return useQuery({
    queryKey: ['lp-catalog'],
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id, name_en, price, is_active').eq('is_active', true).order('name_en');
      if (error) throw error;
      return (data || []) as Array<{ id: string; name_en: string; price: number }>;
    },
  });
}

function TemplatePreviewModal({ template, onClose, onUse }: { template: SectionTemplate; onClose: () => void; onUse: (t: SectionTemplate) => void }) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const content = contentFromSectionTemplate(template.slug);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 sm:p-6" onClick={onClose}>
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col overflow-hidden rounded-lg bg-background" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 border-b p-3">
          <div>
            <p className="text-sm font-medium">{template.name}</p>
            <p className="text-xs text-muted-foreground">{template.description}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button type="button" size="icon" variant={device === 'desktop' ? 'secondary' : 'ghost'} onClick={() => setDevice('desktop')}><Monitor className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant={device === 'mobile' ? 'secondary' : 'ghost'} onClick={() => setDevice('mobile')}><Smartphone className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant="ghost" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-muted/30 p-4">
          <div className={device === 'mobile' ? 'mx-auto max-w-[390px]' : 'mx-auto max-w-full'}>
            <SectionPageRenderer content={content} products={[MOCK_SECTION_PRODUCT]} width={device === 'mobile' ? 390 : 1000} />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t p-3">
          <Button type="button" variant="ghost" onClick={onClose}>ফিরে যান</Button>
          <Button type="button" onClick={() => onUse(template)}>এই টেমপ্লেট ব্যবহার করুন</Button>
        </div>
      </div>
    </div>
  );
}

export function SectionTemplatePicker({ onPick, busy }: { onPick: (content: SectionPageContent, title: string, productId?: string) => void; busy?: boolean }) {
  const [picking, setPicking] = useState<SectionTemplate | null>(null);
  const [previewing, setPreviewing] = useState<SectionTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [productId, setProductId] = useState('');
  const { data: products } = useLpProductCatalog();
  const all = [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE];

  const confirmPick = () => {
    if (!picking) return;
    onPick(contentFromSectionTemplate(picking.slug), title.trim() || picking.name, productId || undefined);
  };

  if (picking) {
    return (
      <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm text-muted-foreground">টেমপ্লেট: <span className="font-medium text-foreground">{picking.name}</span> — এটি শুধু একটি শুরুর পয়েন্ট, তৈরির পর বিল্ডারে গিয়ে প্রতিটি সেকশন সম্পূর্ণ এডিট করা যাবে।</p>
        <div>
          <Label>পেজের শিরোনাম</Label>
          <Input placeholder="পেজের শিরোনাম" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <Label>প্রোডাক্ট <span className="font-normal text-muted-foreground">(ঐচ্ছিক — পরে বিল্ডার থেকেও যোগ/পরিবর্তন করা যাবে)</span></Label>
          <Select value={productId} onValueChange={setProductId}>
            <SelectTrigger><SelectValue placeholder="একটি প্রোডাক্ট বেছে নিন" /></SelectTrigger>
            <SelectContent>
              {(products || []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          <Button disabled={busy} onClick={confirmPick}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'তৈরি করুন'}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setPicking(null)}>ফিরে যান</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">একটি টেমপ্লেট বেছে নিন (একদম খালি পেজ থেকে শুরু করতে চাইলে "Blank" বেছে নিন) — সবকিছু পরে বিল্ডারে এডিট করা যাবে</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {all.map((tpl) => {
          const prev = sectionTemplatePreview(tpl);
          return (
            <div key={tpl.slug} className="flex flex-col items-start gap-2 rounded-lg border p-3 text-left transition hover:border-primary hover:shadow-sm">
              <button type="button" onClick={() => { setPicking(tpl); setTitle(tpl.name); }} className="w-full text-left">
                {/* Zabely parity: its own template grid (NewPageDialog) renders each card's preview
                    at height 230 -- a real, readable look at the template rather than a sliver.
                    This card used h-28 (112px), noticeably smaller/less informative at a glance. */}
                <div className="h-[230px] w-full overflow-hidden rounded border bg-muted" style={{ background: tpl.theme.bg }}>
                  {tpl.slug === 'blank' ? (
                    <div className="flex h-full w-full items-center justify-center" style={{ background: prev.background, color: prev.color }} aria-hidden>
                      <Plus className="h-6 w-6 opacity-70" />
                    </div>
                  ) : (
                    <ScaledSectionPreview content={contentFromSectionTemplate(tpl.slug)} height={230} />
                  )}
                </div>
                <div className="mt-2">
                  <p className="text-sm font-medium leading-tight">{tpl.name}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{tpl.description}</p>
                </div>
              </button>
              {tpl.slug !== 'blank' && (
                <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => setPreviewing(tpl)}>Preview</Button>
              )}
            </div>
          );
        })}
      </div>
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
