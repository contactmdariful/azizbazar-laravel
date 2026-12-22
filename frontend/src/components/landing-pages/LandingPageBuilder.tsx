import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Plus, Trash2, GripVertical, Monitor, Smartphone, ExternalLink } from 'lucide-react';
import { Block, BlockType, BLOCK_LABELS, defaultBlock, defaultTree } from './types';
import { LandingPageRenderer, LpProduct } from './LandingPageRenderer';

interface SelectedProduct { product_id: string; name_en: string; price: number; quantity: number; display_price: number | null }

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

function ContentFields({ block, onChange }: { block: Block; onChange: (props: Record<string, any>) => void }) {
  const p = block.props;
  const set = (k: string, v: any) => onChange({ ...p, [k]: v });
  switch (block.type) {
    case 'hero':
      return <div className="space-y-2">
        <Input placeholder="Eyebrow" value={p.eyebrow || ''} onChange={(e) => set('eyebrow', e.target.value)} />
        <Input placeholder="Heading" value={p.heading || ''} onChange={(e) => set('heading', e.target.value)} />
        <Textarea placeholder="Subheading" value={p.subheading || ''} onChange={(e) => set('subheading', e.target.value)} rows={2} />
        <Input placeholder="Image URL" value={p.imageUrl || ''} onChange={(e) => set('imageUrl', e.target.value)} />
        <Input placeholder="CTA text" value={p.ctaText || ''} onChange={(e) => set('ctaText', e.target.value)} />
      </div>;
    case 'text':
      return <Textarea placeholder="Text (one paragraph per line)" value={p.text || ''} onChange={(e) => set('text', e.target.value)} rows={5} />;
    case 'image':
      return <div className="space-y-2"><Input placeholder="Image URL" value={p.url || ''} onChange={(e) => set('url', e.target.value)} /><Input placeholder="Alt text" value={p.alt || ''} onChange={(e) => set('alt', e.target.value)} /></div>;
    case 'button':
      return <div className="space-y-2"><Input placeholder="Button text" value={p.text || ''} onChange={(e) => set('text', e.target.value)} /><Input placeholder="Link (default #order)" value={p.href || ''} onChange={(e) => set('href', e.target.value)} /></div>;
    case 'countdown':
      return <div className="space-y-2"><Input type="number" placeholder="Minutes" value={p.minutes ?? 30} onChange={(e) => set('minutes', Number(e.target.value))} /><Input placeholder="Label" value={p.label || ''} onChange={(e) => set('label', e.target.value)} /></div>;
    case 'price':
      return <div className="space-y-2">
        <Input type="number" placeholder="Original price (optional — auto if blank)" value={p.originalPrice ?? ''} onChange={(e) => set('originalPrice', e.target.value === '' ? null : Number(e.target.value))} />
        <Input type="number" placeholder="Sale price (optional — auto if blank)" value={p.salePrice ?? ''} onChange={(e) => set('salePrice', e.target.value === '' ? null : Number(e.target.value))} />
        <Input placeholder="Savings label" value={p.savingsLabel || ''} onChange={(e) => set('savingsLabel', e.target.value)} />
      </div>;
    case 'testimonial':
      return <div className="space-y-2"><Input placeholder="Customer name" value={p.name || ''} onChange={(e) => set('name', e.target.value)} /><Textarea placeholder="Quote" value={p.quote || ''} onChange={(e) => set('quote', e.target.value)} rows={2} /><Input type="number" min={1} max={5} placeholder="Rating (1-5)" value={p.rating ?? 5} onChange={(e) => set('rating', Number(e.target.value))} /></div>;
    case 'faq': {
      const items: Array<{ q: string; a: string }> = p.items || [];
      return <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="space-y-1 rounded border p-2">
            <Input placeholder="Question" value={it.q} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], q: e.target.value }; set('items', n); }} />
            <Textarea placeholder="Answer" value={it.a} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], a: e.target.value }; set('items', n); }} rows={2} />
            <Button type="button" size="sm" variant="ghost" onClick={() => set('items', items.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => set('items', [...items, { q: '', a: '' }])}><Plus className="mr-1 h-3 w-3" />Add question</Button>
      </div>;
    }
    case 'trustbadges': {
      const items: string[] = p.items || [];
      return <div className="space-y-2">
        <Textarea placeholder="One per line" value={items.join('\n')} onChange={(e) => set('items', e.target.value.split('\n'))} rows={4} />
      </div>;
    }
    case 'spacer':
      return <Input type="number" placeholder="Height (px)" value={p.height ?? 24} onChange={(e) => set('height', Number(e.target.value))} />;
    case 'productcard':
    case 'orderform':
      return <p className="text-sm text-muted-foreground">এই ব্লকটি স্বয়ংক্রিয়ভাবে পেজের সাথে যুক্ত প্রোডাক্ট থেকে তৈরি হয় — এখানে এডিট করার কিছু নেই, শুধু স্টাইল পরিবর্তন করা যাবে।</p>;
    default:
      return null;
  }
}

function StyleFields({ block, breakpoint, onChange }: { block: Block; breakpoint: 'base' | 'desktop'; onChange: (style: Block['style']) => void }) {
  const cur = breakpoint === 'base' ? block.style.base : (block.style.desktop || {});
  const set = (k: string, v: any) => {
    const next = { ...cur, [k]: v === '' || v == null ? undefined : v };
    onChange(breakpoint === 'base' ? { ...block.style, base: next } : { ...block.style, desktop: next });
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <Input type="color" title="Text color" value={cur.color || '#000000'} onChange={(e) => set('color', e.target.value)} />
      <Input type="color" title="Background" value={cur.background || '#ffffff'} onChange={(e) => set('background', e.target.value)} />
      <Input type="number" placeholder="Font size (px)" value={cur.fontSize ?? ''} onChange={(e) => set('fontSize', e.target.value ? Number(e.target.value) : undefined)} />
      <Input type="number" placeholder="Font weight" value={cur.fontWeight ?? ''} onChange={(e) => set('fontWeight', e.target.value ? Number(e.target.value) : undefined)} />
      <select className="rounded-md border px-2 py-2 text-sm" value={cur.textAlign || ''} onChange={(e) => set('textAlign', e.target.value || undefined)}>
        <option value="">Align (default)</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
      </select>
      <Input type="number" placeholder="Max width (px)" value={cur.maxWidth ?? ''} onChange={(e) => set('maxWidth', e.target.value ? Number(e.target.value) : undefined)} />
      <Input type="number" placeholder="Padding Y (px)" value={cur.paddingY ?? ''} onChange={(e) => set('paddingY', e.target.value ? Number(e.target.value) : undefined)} />
      <Input type="number" placeholder="Padding X (px)" value={cur.paddingX ?? ''} onChange={(e) => set('paddingX', e.target.value ? Number(e.target.value) : undefined)} />
      <Input type="number" placeholder="Border radius (px)" value={cur.borderRadius ?? ''} onChange={(e) => set('borderRadius', e.target.value ? Number(e.target.value) : undefined)} />
    </div>
  );
}

const BLOCK_TYPES: BlockType[] = ['hero', 'text', 'image', 'button', 'countdown', 'price', 'testimonial', 'faq', 'trustbadges', 'productcard', 'orderform', 'spacer'];

export function LandingPageBuilder({ pageId, isAdmin, onBack }: { pageId: string; isAdmin: boolean; onBack: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['landing-page', pageId], queryFn: () => fn('get', { id: pageId }) });
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [tree, setTree] = useState<Block[]>([]);
  const [comboPrice, setComboPrice] = useState<string>('');
  const [products, setProducts] = useState<SelectedProduct[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [breakpoint, setBreakpoint] = useState<'base' | 'desktop'>('base');
  const [saving, setSaving] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setTitle(data.page.title);
    setStatus(data.page.status);
    setTree(data.page.tree && data.page.tree.length ? data.page.tree : defaultTree());
    setComboPrice(data.page.combo_price != null ? String(data.page.combo_price) : '');
    setProducts((data.products || []).map((p: any) => ({ product_id: p.id, name_en: p.name_en, price: Number(p.price), quantity: p.quantity, display_price: p.display_price != null ? Number(p.display_price) : null })));
  }, [data]);

  const { data: catalog } = useQuery({
    queryKey: ['lp-catalog'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('products').select('id, name_en, price, is_active').eq('is_active', true).order('name_en');
      if (error) throw error;
      return (data || []) as Array<{ id: string; name_en: string; price: number }>;
    },
  });

  const previewProducts: LpProduct[] = useMemo(() => products.map((p) => ({ id: p.product_id, name_en: p.name_en, slug: '', price: p.price, quantity: p.quantity, display_price: p.display_price, effective_price: p.display_price ?? p.price })), [products]);
  const selected = tree.find((b) => b.id === selectedId) || null;

  const updateBlock = (id: string, patch: Partial<Block>) => setTree((t) => t.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const addBlock = (type: BlockType) => { const b = defaultBlock(type); setTree((t) => [...t, b]); setSelectedId(b.id); };
  const removeBlock = (id: string) => { setTree((t) => t.filter((b) => b.id !== id)); if (selectedId === id) setSelectedId(null); };
  const moveBlock = (from: string, to: string) => {
    if (from === to) return;
    setTree((t) => {
      const arr = [...t]; const fi = arr.findIndex((b) => b.id === from); const ti = arr.findIndex((b) => b.id === to);
      if (fi < 0 || ti < 0) return t;
      const [item] = arr.splice(fi, 1); arr.splice(ti, 0, item); return arr;
    });
  };

  const save = async (publish?: 'publish' | 'unpublish') => {
    setSaving(true);
    try {
      await fn('update', { id: pageId, title, tree, combo_price: comboPrice === '' ? null : Number(comboPrice) });
      await fn('set_products', { id: pageId, products: products.map((p, i) => ({ product_id: p.product_id, quantity: p.quantity, display_price: p.display_price, sort_order: i })) });
      if (publish) { const r = await fn(publish); setStatus(r.page.status); }
    } catch (e: any) {
      alert(e?.message || 'Could not save');
    } finally { setSaving(false); }
  };

  if (isLoading || !data) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <Button variant="ghost" size="sm" onClick={onBack}>← Back</Button>
        <Input className="max-w-xs" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Page title" />
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{status === 'published' ? 'Published' : 'Draft'}</span>
        <a href={`/lp/${data.page.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary"><ExternalLink className="h-3 w-3" />/lp/{data.page.slug}</a>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={saving} onClick={() => save()}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save draft'}</Button>
          {status === 'published'
            ? <Button size="sm" variant="secondary" disabled={saving} onClick={() => save('unpublish')}>Unpublish</Button>
            : <Button size="sm" disabled={saving} onClick={() => save('publish')}>Publish</Button>}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[220px_1fr_300px]">
        {/* Add block sidebar */}
        <div className="space-y-1 rounded-lg border p-2">
          <p className="mb-1 px-1 text-xs font-semibold uppercase text-muted-foreground">Add block</p>
          {BLOCK_TYPES.map((t) => (
            <Button key={t} variant="outline" size="sm" className="w-full justify-start" onClick={() => addBlock(t)}><Plus className="mr-1 h-3 w-3" />{BLOCK_LABELS[t]}</Button>
          ))}
          <p className="mb-1 mt-4 px-1 text-xs font-semibold uppercase text-muted-foreground">Products / Combo</p>
          <select className="w-full rounded-md border px-2 py-2 text-sm" onChange={(e) => {
            const id = e.target.value; if (!id) return; const prod = (catalog || []).find((c) => c.id === id);
            if (prod && !products.some((p) => p.product_id === id)) setProducts((ps) => [...ps, { product_id: id, name_en: prod.name_en, price: Number(prod.price), quantity: 1, display_price: null }]);
            e.target.value = '';
          }}>
            <option value="">+ Add product…</option>
            {(catalog || []).filter((c) => !products.some((p) => p.product_id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}
          </select>
          {products.map((p) => (
            <div key={p.product_id} className="rounded border p-2 text-xs">
              <div className="flex items-center justify-between"><span className="truncate font-medium">{p.name_en}</span><button onClick={() => setProducts((ps) => ps.filter((x) => x.product_id !== p.product_id))}><Trash2 className="h-3 w-3 text-destructive" /></button></div>
              <div className="mt-1 flex gap-1">
                <Input type="number" min={1} className="h-7 text-xs" value={p.quantity} onChange={(e) => setProducts((ps) => ps.map((x) => (x.product_id === p.product_id ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x)))} />
                <Input type="number" placeholder={`৳${p.price}`} className="h-7 text-xs" value={p.display_price ?? ''} onChange={(e) => setProducts((ps) => ps.map((x) => (x.product_id === p.product_id ? { ...x, display_price: e.target.value === '' ? null : Number(e.target.value) } : x)))} />
              </div>
            </div>
          ))}
          {products.length > 1 && <Input className="mt-2" type="number" placeholder="Combo price (optional)" value={comboPrice} onChange={(e) => setComboPrice(e.target.value)} />}
        </div>

        {/* Canvas */}
        <div className="min-w-0 space-y-2 overflow-auto rounded-lg border bg-muted/20 p-2">
          {tree.map((b) => (
            <div
              key={b.id}
              draggable
              onDragStart={() => setDragId(b.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (dragId) moveBlock(dragId, b.id); setDragId(null); }}
              onClick={() => setSelectedId(b.id)}
              className={`flex cursor-pointer items-center gap-2 rounded-md border bg-card p-2 text-sm ${selectedId === b.id ? 'border-primary ring-1 ring-primary' : ''}`}
            >
              <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />
              <span className="flex-1 truncate">{BLOCK_LABELS[b.type]}</span>
              <button onClick={(e) => { e.stopPropagation(); removeBlock(b.id); }}><Trash2 className="h-4 w-4 text-destructive" /></button>
            </div>
          ))}
          <div className="mt-4 rounded-lg border-2 border-dashed p-2">
            <p className="mb-2 px-1 text-xs font-semibold text-muted-foreground">Live preview</p>
            <div className="mx-auto max-w-sm overflow-hidden rounded-lg border bg-background">
              <LandingPageRenderer tree={tree} products={previewProducts} comboPrice={comboPrice === '' ? null : Number(comboPrice)} slug={data.page.slug} />
            </div>
          </div>
        </div>

        {/* Settings panel */}
        <div className="space-y-3 rounded-lg border p-3">
          {selected ? (
            <>
              <p className="text-sm font-semibold">{BLOCK_LABELS[selected.type]}</p>
              <ContentFields block={selected} onChange={(props) => updateBlock(selected.id, { props })} />
              <Tabs value={breakpoint} onValueChange={(v) => setBreakpoint(v as any)}>
                <TabsList className="w-full">
                  <TabsTrigger value="base" className="flex-1"><Smartphone className="mr-1 h-3 w-3" />Mobile (base)</TabsTrigger>
                  <TabsTrigger value="desktop" className="flex-1"><Monitor className="mr-1 h-3 w-3" />Desktop override</TabsTrigger>
                </TabsList>
              </Tabs>
              <StyleFields block={selected} breakpoint={breakpoint} onChange={(style) => updateBlock(selected.id, { style })} />
            </>
          ) : <p className="text-sm text-muted-foreground">একটি ব্লক সিলেক্ট করুন এডিট করতে।</p>}
        </div>
      </div>
    </div>
  );
}
