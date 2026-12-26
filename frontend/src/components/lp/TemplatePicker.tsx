import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BLANK_TEMPLATE, TEMPLATES, contentFromTemplate } from '@/lib/lp/presets';
import type { PageContent } from '@/lib/lp/model';
import { toEngineProduct } from '@/lib/lp/azizProduct';
import Render from './Render';
import { MOCK_PRODUCT, ScaledPreview } from './TemplatePreview';

/** Zabely's "New landing page" screen: page name, product, then a grid of live template previews. */
export function TemplatePicker({ onPick, busy, initialTpl = 'classic' }: { onPick: (content: PageContent, title: string, productId?: string) => void; busy?: boolean; initialTpl?: string }) {
  const [tpl, setTpl] = useState(initialTpl);
  const [title, setTitle] = useState('');
  const [productId, setProductId] = useState('');
  const [full, setFull] = useState<string | null>(null);
  const [fullMobile, setFullMobile] = useState(false);
  const { data: products = [] } = useQuery({
    queryKey: ['lp-catalog-v3'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('products').select('id, name_en, slug, price, compare_price, is_active').eq('is_active', true).order('name_en');
      if (error) throw error;
      return (data || []) as Array<{ id: string; name_en: string; slug: string; price: number; compare_price: number | null }>;
    },
    staleTime: 60_000,
  });
  const { data: imgs = [] } = useQuery({
    queryKey: ['lp-product-images', productId],
    enabled: !!productId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('product_images').select('image_url, sort_order').eq('product_id', productId).order('sort_order');
      if (error) throw error;
      return (data || []).map((r: any) => r.image_url as string);
    },
  });
  const prod = products.find((p) => p.id === productId);
  const preview = useMemo(() => (prod ? toEngineProduct([{ ...prod, price: Number(prod.price), quantity: 1, images: imgs }]) : null) || MOCK_PRODUCT, [prod, imgs]);
  const all = [...TEMPLATES, BLANK_TEMPLATE];
  const name = (all.find((t) => t.key === tpl) || all[0]).name;

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <p className="text-lg font-semibold">New landing page</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>Page name</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Honey offer page" /></div>
        <div><Label>Product</Label>
          <Select value={productId} onValueChange={setProductId}><SelectTrigger><SelectValue placeholder="Choose a product" /></SelectTrigger>
            <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en}</SelectItem>)}</SelectContent></Select></div>
      </div>
      <div>
        <Label>Choose a template <span className="font-normal text-muted-foreground">(everything in it can be edited afterwards)</span></Label>
        <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {all.map((t) => (
            <div key={t.key} className={`overflow-hidden rounded-xl border bg-card transition ${tpl === t.key ? 'border-primary ring-2 ring-primary' : 'hover:border-primary/50'}`}>
              <button type="button" onClick={() => setTpl(t.key)} className="block w-full text-left">
                <ScaledPreview content={contentFromTemplate(t.key)} product={preview} height={230} className="border-b" />
                <div className="p-3"><p className="font-semibold">{t.name}</p><p className="line-clamp-2 text-xs text-muted-foreground">{t.description}</p></div>
              </button>
              <div className="flex gap-2 px-3 pb-3"><Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-xs" onClick={() => setFull(t.key)}>Preview</Button></div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end">
        <Button disabled={busy} onClick={() => onPick(contentFromTemplate(tpl), title.trim() || name, productId || undefined)}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create page</Button>
      </div>
      <Dialog open={!!full} onOpenChange={(o) => !o && setFull(null)}>
        <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col">
          <DialogHeader><DialogTitle className="flex items-center gap-3">Template preview
            <span className="flex gap-1"><Button size="sm" variant={fullMobile ? 'outline' : 'default'} onClick={() => setFullMobile(false)}>Desktop</Button><Button size="sm" variant={fullMobile ? 'default' : 'outline'} onClick={() => setFullMobile(true)}>Mobile</Button></span>
            <Button size="sm" className="ml-auto" onClick={() => { if (full) setTpl(full); setFull(null); }}>Use this template</Button></DialogTitle></DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-muted/40 p-2">
            {full && <div style={{ width: fullMobile ? 390 : '100%', margin: '0 auto' }}><Render content={contentFromTemplate(full)} product={preview} /></div>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
