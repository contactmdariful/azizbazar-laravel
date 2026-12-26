import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Plus, Trash2, Monitor, Smartphone, Tablet, ExternalLink, Redo2, Undo2, Clipboard, ClipboardPaste, Sparkles, History, RotateCcw } from 'lucide-react';
import { Block, BlockType, BlockStyle, StyleBreakpoint, BLOCK_LABELS, BLOCK_GROUPS, defaultBlock, defaultTree, LandingPageTheme, THEME_TOKEN_LABELS, THEME_COLOR_TOKEN_KEYS } from './types';
import { LandingPageRenderer, LpProduct, type LandingPageEditHooks } from './LandingPageRenderer';
import { DevicePreviewFrame } from './DevicePreviewFrame';
import { locateBlock, findBlock, updateBlockById, removeBlockById, duplicateBlockById, moveBlockTo, moveBlockUp, moveBlockDown, flattenTree, insertBlockAt as treeInsertBlockAt, cloneBlockWithNewIds, type Location } from './blockTree';
import { LP_FONT_OPTIONS } from './lpFonts';
import { LayersPanel } from './LayersPanel';

// Preview-only device widths. These never affect the stored tree or the public page — they just
// change which pixel width the in-builder preview iframe renders at, so the existing mobile-base /
// desktop-override (@media min-width:860px) block styles can actually be previewed either way
// without leaving the editor.
const PREVIEW_DEVICES = {
  mobile: { width: 375, height: 640, icon: Smartphone, label: 'Mobile' },
  tablet: { width: 768, height: 640, icon: Tablet, label: 'Tablet' },
  desktop: { width: 1180, height: 720, icon: Monitor, label: 'Desktop' },
} as const;
type PreviewDevice = keyof typeof PREVIEW_DEVICES;

interface SelectedProduct { product_id: string; name_en: string; price: number; quantity: number; display_price: number | null }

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

// Which top-level, plain-text props of each block type the "Rewrite with AI" quick-action bar
// may touch — deliberately scoped to simple scalar fields (not array items like FAQ/testimonial
// lists) so one click always rewrites the whole visible text of the block, nothing partial.
export const AI_REWRITABLE_FIELDS: Partial<Record<BlockType, string[]>> = {
  hero: ['eyebrow', 'heading', 'subheading', 'ctaText'],
  text: ['text'],
  button: ['text'],
  testimonial: ['quote'],
  iconbox: ['heading', 'text'],
  price: ['savingsLabel'],
  countdown: ['label'],
  stickycta: ['text'],
  badge: ['text'],
  statgauge: ['label'],
  problemsolution: ['problemHeading', 'problemText', 'solutionHeading', 'solutionText'],
  socialproofbar: ['label'],
  sharebar: ['label'],
};

const AI_PRESETS = ['আরও আকর্ষণীয় করো', 'আরও সংক্ষিপ্ত করো', 'আরও বিশ্বাসযোগ্য করো'];
const COPIED_STYLE_KEY = 'lp_copied_style'; // sessionStorage — a clipboard for this tab/session only, never saved to the page itself.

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
      return <Textarea placeholder="One per line" value={items.join('\n')} onChange={(e) => set('items', e.target.value.split('\n'))} rows={4} />;
    }
    case 'spacer':
      return <Input type="number" placeholder="Height (px)" value={p.height ?? 24} onChange={(e) => set('height', Number(e.target.value))} />;
    case 'divider':
      return <div className="space-y-2"><Input type="number" placeholder="Thickness (px)" value={p.thickness ?? 1} onChange={(e) => set('thickness', Number(e.target.value))} /><Input type="number" placeholder="Width %" value={p.widthPct ?? 100} onChange={(e) => set('widthPct', Number(e.target.value))} /></div>;
    case 'gallery': {
      const images: string[] = p.images || [];
      return <div className="space-y-2">
        <Textarea placeholder="One image URL per line" value={images.join('\n')} onChange={(e) => set('images', e.target.value.split('\n'))} rows={4} />
      </div>;
    }
    case 'video':
      return <div className="space-y-2">
        <Input placeholder="YouTube / Facebook / direct video URL" value={p.url || ''} onChange={(e) => set('url', e.target.value)} />
        <select className="w-full rounded-md border px-2 py-2 text-sm" value={p.ratio || '16:9'} onChange={(e) => set('ratio', e.target.value)}>
          <option value="16:9">16:9 (landscape)</option><option value="9:16">9:16 (reel/story)</option><option value="1:1">1:1 (square)</option>
        </select>
      </div>;
    case 'iconbox':
      return <div className="space-y-2"><Input placeholder="Icon (emoji)" value={p.icon || ''} onChange={(e) => set('icon', e.target.value)} /><Input placeholder="Heading" value={p.heading || ''} onChange={(e) => set('heading', e.target.value)} /><Textarea placeholder="Text" value={p.text || ''} onChange={(e) => set('text', e.target.value)} rows={2} /></div>;
    case 'stats': {
      const items: Array<{ label: string; value: number; suffix?: string }> = p.items || [];
      return <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="flex items-center gap-1">
            <Input className="flex-1" placeholder="Label" value={it.label} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], label: e.target.value }; set('items', n); }} />
            <Input className="w-20" type="number" placeholder="Value" value={it.value} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], value: Number(e.target.value) }; set('items', n); }} />
            <Input className="w-14" placeholder="Suffix" value={it.suffix || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], suffix: e.target.value }; set('items', n); }} />
            <button onClick={() => set('items', items.filter((_, j) => j !== i))}><Trash2 className="h-3 w-3 text-destructive" /></button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => set('items', [...items, { label: '', value: 0, suffix: '' }])}><Plus className="mr-1 h-3 w-3" />Add stat</Button>
      </div>;
    }
    case 'testimonialcarousel': {
      const items: Array<{ name: string; quote: string; rating?: number }> = p.items || [];
      return <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="space-y-1 rounded border p-2">
            <Input placeholder="Name" value={it.name} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], name: e.target.value }; set('items', n); }} />
            <Textarea placeholder="Quote" value={it.quote} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], quote: e.target.value }; set('items', n); }} rows={2} />
            <Button type="button" size="sm" variant="ghost" onClick={() => set('items', items.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => set('items', [...items, { name: '', quote: '', rating: 5 }])}><Plus className="mr-1 h-3 w-3" />Add testimonial</Button>
      </div>;
    }
    case 'socialproofbar':
      return <div className="space-y-2"><Input placeholder="Label" value={p.label || ''} onChange={(e) => set('label', e.target.value)} /><Textarea placeholder="One name per line" value={(p.items || []).join('\n')} onChange={(e) => set('items', e.target.value.split('\n'))} rows={3} /></div>;
    case 'sharebar':
      return <div className="space-y-2"><Input placeholder="Label" value={p.label || ''} onChange={(e) => set('label', e.target.value)} />
        <div className="flex gap-3 text-sm">
          {(['facebook', 'whatsapp', 'messenger'] as const).map((pl) => (
            <label key={pl} className="flex items-center gap-1"><input type="checkbox" checked={(p.platforms || []).includes(pl)} onChange={(e) => { const cur: string[] = p.platforms || []; set('platforms', e.target.checked ? [...cur, pl] : cur.filter((x) => x !== pl)); }} />{pl}</label>
          ))}
        </div>
      </div>;
    case 'pricingtable': {
      const tiers: Array<{ name: string; price: number; features: string[]; highlighted?: boolean }> = p.tiers || [];
      return <div className="space-y-2">
        {tiers.map((t, i) => (
          <div key={i} className="space-y-1 rounded border p-2">
            <Input placeholder="Tier name" value={t.name} onChange={(e) => { const n = [...tiers]; n[i] = { ...n[i], name: e.target.value }; set('tiers', n); }} />
            <Input type="number" placeholder="Price" value={t.price} onChange={(e) => { const n = [...tiers]; n[i] = { ...n[i], price: Number(e.target.value) }; set('tiers', n); }} />
            <Textarea placeholder="Features, one per line" value={(t.features || []).join('\n')} onChange={(e) => { const n = [...tiers]; n[i] = { ...n[i], features: e.target.value.split('\n') }; set('tiers', n); }} rows={2} />
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!t.highlighted} onChange={(e) => { const n = [...tiers]; n[i] = { ...n[i], highlighted: e.target.checked }; set('tiers', n); }} />Highlighted</label>
            <Button type="button" size="sm" variant="ghost" onClick={() => set('tiers', tiers.filter((_, j) => j !== i))}>Remove tier</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => set('tiers', [...tiers, { name: '', price: 0, features: [], highlighted: false }])}><Plus className="mr-1 h-3 w-3" />Add tier</Button>
      </div>;
    }
    case 'stickycta':
      return <div className="space-y-2"><Input placeholder="Button text" value={p.text || ''} onChange={(e) => set('text', e.target.value)} /><Input placeholder="Link (default #order)" value={p.href || ''} onChange={(e) => set('href', e.target.value)} /><p className="text-xs text-muted-foreground">মোবাইলে স্ক্রিনের নিচে ফিক্সড থাকবে, ডেস্কটপে দেখাবে না।</p></div>;
    case 'columns': {
      const columns: Array<{ blocks: Block[] }> = p.columns || [];
      const setCount = (n: number) => {
        const next = [...columns];
        while (next.length < n) next.push({ blocks: [] });
        while (next.length > n) next.pop();
        onChange({ ...p, count: n, columns: next });
      };
      // Each column's own blocks are now edited directly on the canvas (see the nested rows under
      // this block there) -- real drag-and-drop in/out/between columns, and the same Style tab as
      // any top-level block. This panel only holds the column *count*, which isn't a block itself.
      return <div className="space-y-3">
        <div className="flex gap-1">
          {[2, 3, 4].map((n) => <Button key={n} type="button" size="sm" variant={p.count === n ? 'default' : 'outline'} onClick={() => setCount(n)}>{n} কলাম</Button>)}
        </div>
        <p className="text-xs text-muted-foreground">প্রতিটি কলামের ভেতরের ব্লক ক্যানভাসে, এই ব্লকের ঠিক নিচে এডিট করুন — টেনে এনে সাজানো যাবে।</p>
      </div>;
    }
    case 'tabs': {
      const tabs: Array<{ label: string; blocks: Block[] }> = p.tabs || [];
      return <div className="space-y-3">
        {tabs.map((tab, ti) => (
          <div key={ti} className="flex items-center gap-1">
            <Input className="h-7 flex-1 text-xs" value={tab.label} onChange={(e) => { const nt = [...tabs]; nt[ti] = { ...nt[ti], label: e.target.value }; onChange({ ...p, tabs: nt }); }} />
            <button onClick={() => onChange({ ...p, tabs: tabs.filter((_, j) => j !== ti) })}><Trash2 className="h-3 w-3 text-destructive" /></button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...p, tabs: [...tabs, { label: `ট্যাব ${tabs.length + 1}`, blocks: [] }] })}><Plus className="mr-1 h-3 w-3" />Add tab</Button>
        <p className="text-xs text-muted-foreground">প্রতিটি ট্যাবের ভেতরের ব্লক ক্যানভাসে, এই ব্লকের ঠিক নিচে এডিট করুন — টেনে এনে সাজানো যাবে।</p>
      </div>;
    }
    case 'productcard':
    case 'orderform':
      return <p className="text-sm text-muted-foreground">এই ব্লকটি স্বয়ংক্রিয়ভাবে পেজের সাথে যুক্ত প্রোডাক্ট থেকে তৈরি হয় — এখানে এডিট করার কিছু নেই, শুধু স্টাইল পরিবর্তন করা যাবে।</p>;
    case 'badge':
      return <div className="space-y-2"><Input placeholder="Icon (emoji, optional)" value={p.icon || ''} onChange={(e) => set('icon', e.target.value)} /><Input placeholder="Badge text" value={p.text || ''} onChange={(e) => set('text', e.target.value)} /></div>;
    case 'beforeafter':
      return <div className="space-y-2">
        <Input placeholder="Before image URL" value={p.beforeUrl || ''} onChange={(e) => set('beforeUrl', e.target.value)} />
        <Input placeholder="After image URL" value={p.afterUrl || ''} onChange={(e) => set('afterUrl', e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <Input placeholder="Before label" value={p.beforeLabel || ''} onChange={(e) => set('beforeLabel', e.target.value)} />
          <Input placeholder="After label" value={p.afterLabel || ''} onChange={(e) => set('afterLabel', e.target.value)} />
        </div>
      </div>;
    case 'statgauge':
      return <div className="space-y-2">
        <Input type="number" min={0} max={100} placeholder="Value (0-100)" value={p.value ?? 88} onChange={(e) => set('value', Number(e.target.value))} />
        <Input placeholder="Suffix (default %)" value={p.suffix ?? ''} onChange={(e) => set('suffix', e.target.value)} />
        <Input placeholder="Label" value={p.label || ''} onChange={(e) => set('label', e.target.value)} />
      </div>;
    case 'problemsolution':
      return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 rounded border p-2">
          <p className="text-xs font-semibold text-muted-foreground">সমস্যা</p>
          <Input placeholder="Icon (emoji)" value={p.problemIcon || ''} onChange={(e) => set('problemIcon', e.target.value)} />
          <Input placeholder="Heading" value={p.problemHeading || ''} onChange={(e) => set('problemHeading', e.target.value)} />
          <Textarea placeholder="Text" value={p.problemText || ''} onChange={(e) => set('problemText', e.target.value)} rows={2} />
        </div>
        <div className="space-y-1.5 rounded border p-2">
          <p className="text-xs font-semibold text-muted-foreground">সমাধান</p>
          <Input placeholder="Icon (emoji)" value={p.solutionIcon || ''} onChange={(e) => set('solutionIcon', e.target.value)} />
          <Input placeholder="Heading" value={p.solutionHeading || ''} onChange={(e) => set('solutionHeading', e.target.value)} />
          <Textarea placeholder="Text" value={p.solutionText || ''} onChange={(e) => set('solutionText', e.target.value)} rows={2} />
        </div>
      </div>;
    case 'numberedfeatures': {
      const items: Array<{ number: string; category?: string; heading: string; text?: string }> = p.items || [];
      return <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="space-y-1 rounded border p-2">
            <div className="grid grid-cols-2 gap-1">
              <Input placeholder="Number (e.g. ০১)" value={it.number} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], number: e.target.value }; set('items', n); }} />
              <Input placeholder="Category" value={it.category || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], category: e.target.value }; set('items', n); }} />
            </div>
            <Input placeholder="Heading" value={it.heading} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], heading: e.target.value }; set('items', n); }} />
            <Textarea placeholder="Text" value={it.text || ''} onChange={(e) => { const n = [...items]; n[i] = { ...n[i], text: e.target.value }; set('items', n); }} rows={2} />
            <Button type="button" size="sm" variant="ghost" onClick={() => set('items', items.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => set('items', [...items, { number: String(items.length + 1).padStart(2, '0'), category: '', heading: '', text: '' }])}><Plus className="mr-1 h-3 w-3" />Add feature</Button>
      </div>;
    }
    case 'comparisontable': {
      const columns: string[] = p.columns || [];
      const rows: Array<{ label: string; values: boolean[] }> = p.rows || [];
      return <div className="space-y-2">
        <Textarea placeholder="Column headers, one per line (first = your product)" value={columns.join('\n')} onChange={(e) => set('columns', e.target.value.split('\n'))} rows={2} />
        {rows.map((r, i) => (
          <div key={i} className="space-y-1 rounded border p-2">
            <Input placeholder="Row label" value={r.label} onChange={(e) => { const n = [...rows]; n[i] = { ...n[i], label: e.target.value }; set('rows', n); }} />
            <div className="flex flex-wrap gap-2">
              {columns.map((c, ci) => (
                <label key={ci} className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={!!r.values?.[ci]} onChange={(e) => { const n = [...rows]; const vals = [...(r.values || [])]; vals[ci] = e.target.checked; n[i] = { ...n[i], values: vals }; set('rows', n); }} />{c || `Col ${ci + 1}`}
                </label>
              ))}
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => set('rows', rows.filter((_, j) => j !== i))}>Remove row</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => set('rows', [...rows, { label: '', values: columns.map(() => false) }])}><Plus className="mr-1 h-3 w-3" />Add row</Button>
      </div>;
    }
    default:
      return null;
  }
}

// Phase 6 (ধাপ ৬ — hosted Bangla fonts): this used to be a locally-hardcoded, incomplete list (only
// 2 of the lpFonts.ts module's Bangla options, and no page-wide default picker anywhere — see the
// "Theme font" control added below). Deriving it from LP_FONT_OPTIONS keeps this per-block
// override list and the page-wide default picker always in sync with exactly one source of truth.
const FONT_STACKS: Array<[string, string]> = LP_FONT_OPTIONS.map((f) => [f.stack, f.label]);

// A colour field that can either hold a literal hex (picked with the native colour input) or be
// live-bound to one of the page's theme tokens (picked from the dropdown) -- see the BlockStyle
// doc comment in types.ts. Binding to a token means editing that token later repaints every block
// bound to it, in both the builder preview and the live page; a literal colour never changes on
// its own. Only tokens the page has actually set (non-empty) are offered.
function ColorField({ label, value, theme, onChange }: { label: string; value: string | undefined; theme: LandingPageTheme; onChange: (v: string | undefined) => void }) {
  // Only colour-valued tokens are offerable here (THEME_TOKEN_LABELS also documents non-colour
  // tokens like `radius`/`dark` added in Phase 2 — those must never reach a <input type="color">).
  const tokenKeys = THEME_COLOR_TOKEN_KEYS.filter((k) => theme[k]);
  const isToken = typeof value === 'string' && value.startsWith('token:');
  const tokenName = isToken ? value!.slice(6) : '';
  const literal = isToken ? (theme[tokenName as keyof LandingPageTheme] || '#000000') : (value || '#000000');
  return (
    <div className="col-span-2 flex items-center gap-1.5">
      <Input type="color" title={label} className="w-12 shrink-0 p-0.5" value={literal} disabled={isToken} onChange={(e) => onChange(e.target.value)} />
      <select className="flex-1 rounded-md border px-1.5 py-1.5 text-xs" value={isToken ? tokenName : ''} onChange={(e) => onChange(e.target.value ? `token:${e.target.value}` : literal)}>
        <option value="">{label} (custom)</option>
        {tokenKeys.map((k) => <option key={k} value={k}>{label}: {THEME_TOKEN_LABELS[k]} (থিম)</option>)}
      </select>
    </div>
  );
}

const BREAKPOINT_RANGES: Record<StyleBreakpoint, string> = { base: 'সব স্ক্রিন (মোবাইল-ফার্স্ট)', tablet: '৬৪০-৮৫৯px (ট্যাবলেট)', desktop: '≥৮৬০px (ডেস্কটপ)' };

function StyleFields({ block, breakpoint, theme, onChange }: { block: Block; breakpoint: StyleBreakpoint; theme: LandingPageTheme; onChange: (style: Block['style']) => void }) {
  const cur: BlockStyle = breakpoint === 'base' ? block.style.base : (block.style[breakpoint] || {});
  const isOverride = breakpoint !== 'base';
  const set = (k: string, v: any) => {
    const next = { ...cur, [k]: v === '' || v == null ? undefined : v };
    onChange({ ...block.style, [breakpoint]: next });
  };
  // Visually flags which fields actually have an override set at this breakpoint (vs. falling
  // back to "base"), with a one-click way to clear a single field's override.
  const wrap = (k: keyof BlockStyle, node: ReactNode) => {
    const overridden = isOverride && cur[k] !== undefined;
    if (!overridden) return node;
    return (
      <div className="relative rounded-md ring-2 ring-primary/70">
        {node}
        <button type="button" title="এই ব্রেকপয়েন্টের ওভাররাইড মুছুন" onClick={() => set(k as string, undefined)}
          className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground shadow">×</button>
      </div>
    );
  };
  const overrideCount = isOverride ? Object.values(cur).filter((v) => v !== undefined).length : 0;
  return (
    <div className="space-y-2">
      {isOverride && (
        <div className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1 text-[11px] text-muted-foreground">
          <span>{overrideCount} টি ফিল্ড ওভাররাইড করা আছে এই ব্রেকপয়েন্টে</span>
          {overrideCount > 0 && <button type="button" className="font-semibold text-primary" onClick={() => onChange({ ...block.style, [breakpoint]: undefined })}>সব রিসেট</button>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {wrap('color', <ColorField label="Text" value={cur.color} theme={theme} onChange={(v) => set('color', v)} />)}
        {wrap('background', <ColorField label="Background" value={cur.background} theme={theme} onChange={(v) => set('background', v)} />)}
        {wrap('backgroundImage', <Input className="col-span-2" placeholder="Background image URL (optional)" value={cur.backgroundImage || ''} onChange={(e) => set('backgroundImage', e.target.value)} />)}
        {wrap('backgroundOverlay', <Input className="col-span-2" placeholder="Overlay color (e.g. rgba(0,0,0,.4))" value={cur.backgroundOverlay || ''} onChange={(e) => set('backgroundOverlay', e.target.value)} />)}
        {wrap('fontSize', <Input type="number" placeholder="Font size (px)" value={cur.fontSize ?? ''} onChange={(e) => set('fontSize', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('fontWeight', <Input type="number" placeholder="Font weight" value={cur.fontWeight ?? ''} onChange={(e) => set('fontWeight', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('fontFamily', <select className="col-span-2 rounded-md border px-2 py-2 text-sm" value={cur.fontFamily || ''} onChange={(e) => set('fontFamily', e.target.value || undefined)}>
          {FONT_STACKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>)}
        {wrap('textAlign', <select className="rounded-md border px-2 py-2 text-sm" value={cur.textAlign || ''} onChange={(e) => set('textAlign', e.target.value || undefined)}>
          <option value="">Align (default)</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
        </select>)}
        {wrap('maxWidth', <Input type="number" placeholder="Max width (px)" value={cur.maxWidth ?? ''} onChange={(e) => set('maxWidth', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('paddingY', <Input type="number" placeholder="Padding Y (px)" value={cur.paddingY ?? ''} onChange={(e) => set('paddingY', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('paddingX', <Input type="number" placeholder="Padding X (px)" value={cur.paddingX ?? ''} onChange={(e) => set('paddingX', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('marginY', <Input type="number" placeholder="Margin Y (px)" value={cur.marginY ?? ''} onChange={(e) => set('marginY', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('marginX', <Input type="number" placeholder="Margin X (px)" value={cur.marginX ?? ''} onChange={(e) => set('marginX', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('borderRadius', <Input type="number" placeholder="Border radius (px)" value={cur.borderRadius ?? ''} onChange={(e) => set('borderRadius', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('borderWidth', <Input type="number" placeholder="Border width (px)" value={cur.borderWidth ?? ''} onChange={(e) => set('borderWidth', e.target.value ? Number(e.target.value) : undefined)} />)}
        {wrap('borderColor', <ColorField label="Border" value={cur.borderColor} theme={theme} onChange={(v) => set('borderColor', v)} />)}
        {wrap('boxShadow', <select className="rounded-md border px-2 py-2 text-sm" value={cur.boxShadow || ''} onChange={(e) => set('boxShadow', (e.target.value || undefined) as any)}>
          <option value="">Shadow (none)</option><option value="sm">Shadow: small</option><option value="md">Shadow: medium</option><option value="lg">Shadow: large</option>
        </select>)}
        {wrap('opacity', <Input type="number" min={0} max={100} placeholder="Opacity % (0-100)" value={cur.opacity ?? ''} onChange={(e) => set('opacity', e.target.value ? Number(e.target.value) : undefined)} />)}
      </div>
    </div>
  );
}

// Flat list derived from BLOCK_GROUPS — used where the palette's category headers don't matter
// (e.g. drag/drop type validation). The palette itself renders BLOCK_GROUPS directly, below.
const BLOCK_TYPES: BlockType[] = BLOCK_GROUPS.flatMap((g) => g.types);

export function LandingPageBuilder({ pageId, isAdmin, onBack }: { pageId: string; isAdmin: boolean; onBack: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['landing-page', pageId], queryFn: () => fn('get', { id: pageId }) });
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [tree, setTree] = useState<Block[]>([]);
  const [comboPrice, setComboPrice] = useState<string>('');
  const [theme, setTheme] = useState<LandingPageTheme>({});
  const [products, setProducts] = useState<SelectedProduct[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Zabely parity (ধাপ ৩২+ "Layers" tab): a ref to the canvas's wrapping div so the Layers tree
  // panel (below) can reach into the live preview iframe and scroll a clicked block into view --
  // DevicePreviewFrame renders its own <iframe> internally and doesn't expose a ref for it, but
  // there's only ever one iframe inside this wrapper, so querying for it here is reliable.
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const [leftTab, setLeftTab] = useState<'add' | 'layers'>('add');
  const scrollBlockIntoView = (id: string) => {
    const iframe = canvasWrapRef.current?.querySelector('iframe');
    const el = iframe?.contentDocument?.getElementById(`lpblk-${id}`);
    // jsdom (unit tests) doesn't implement scrollIntoView -- guard so a Layers-tab click never
    // throws there (or in any environment lacking it); real browsers always have it.
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const [breakpoint, setBreakpoint] = useState<StyleBreakpoint>('base');
  const [saving, setSaving] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragNewType, setDragNewType] = useState<BlockType | null>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('mobile');
  // Simple linear undo/redo stack of prior tree snapshots (bounded, in-memory only — resets on reload).
  const [history, setHistory] = useState<Block[][]>([]);
  const [future, setFuture] = useState<Block[][]>([]);
  // SEO fields (Phase 4 already built full backend support for these — title/meta/OG image/noindex
  // flow through SSR into real <title>/<meta> tags on the public page — this is just the first UI
  // surfacing them for editing).
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [ogImage, setOgImage] = useState('');
  const [noindex, setNoindex] = useState(false);
  // Zabely parity (ধাপ ৩২+): page-scoped Custom CSS + "Paste your own HTML instead" full
  // custom-HTML mode -- the two real builder-UX gaps left from the earlier Zabely comparison.
  // `mode: 'html'` switches the whole page to raw `customHtml` (rendered sandboxed, order-form
  // auto-injected below); `customCss` applies only on the published page, scoped to that page's
  // own root id (see LandingPageRenderer.tsx) so it can never leak into another page.
  const [mode, setMode] = useState<'builder' | 'html'>('builder');
  const [customHtml, setCustomHtml] = useState('');
  const [customCss, setCustomCss] = useState('');
  // History / revisions panel (Phase 1 already built the full backend: revisions/revision/revision_restore).
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revisions, setRevisions] = useState<Array<{ id: string; title: string; status: string; created_at: string }>>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  // "My blocks" reusable-section library (Phase 1/ধাপ ২৩ already built the full backend —
  // blocks_list/block_save/block_delete — this is its first frontend UI, Phase 6/ধাপ ৬).
  const [myBlocks, setMyBlocks] = useState<Array<{ id: string; name: string; blocks: Block[] }>>([]);
  const [myBlocksLoading, setMyBlocksLoading] = useState(true);
  const loadMyBlocks = async () => {
    try { const r = await fn('blocks_list'); setMyBlocks(r.blocks || []); }
    catch { /* non-critical — the Add-panel just shows an empty library */ }
    finally { setMyBlocksLoading(false); }
  };
  useEffect(() => { loadMyBlocks(); }, []);
  // "Start over with a template" (Phase 6/ধাপ ৬ "preset helper") — Zabely's in-editor template
  // switcher (LandingPageEditor.tsx) ported here: templates were previously only applicable when
  // CREATING a page (LandingPageTemplatePicker / the standalone Templates admin page); there was no
  // way to reset an EXISTING page's content to a different template's starting point.
  const [templates, setTemplates] = useState<Array<{ id: string; name: string; tree: Block[] }>>([]);
  useEffect(() => {
    fn('templates_list').then((r) => setTemplates(r.templates || [])).catch(() => { /* non-critical */ });
  }, []);
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);

  useEffect(() => {
    if (!data) return;
    setTitle(data.page.title);
    setStatus(data.page.status);
    setTree(data.page.tree && data.page.tree.length ? data.page.tree : defaultTree());
    setComboPrice(data.page.combo_price != null ? String(data.page.combo_price) : '');
    setTheme(data.page.theme || {});
    setSeoTitle(data.page.seo_title || '');
    setSeoDescription(data.page.seo_description || '');
    setOgImage(data.page.og_image || '');
    setNoindex(!!data.page.noindex);
    setMode(data.page.mode === 'html' ? 'html' : 'builder');
    setCustomHtml(data.page.custom_html || '');
    setCustomCss(data.page.custom_css || '');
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
  // `selected` resolves wherever the block actually lives -- top-level or nested inside a
  // columns/tabs container -- so the single Content/Style panel below works identically either
  // way (see blockTree.ts). `selectedLoc` is used only to show a small "নেস্টেড" location hint.
  const selected = selectedId ? findBlock(tree, selectedId) : null;
  const selectedLoc: Location | null = selectedId ? locateBlock(tree, selectedId) : null;

  const withHistory = (mutate: (t: Block[]) => Block[]) => {
    setHistory((h) => [...h.slice(-19), tree]);
    setFuture([]);
    setTree(mutate);
  };
  const undo = () => setHistory((h) => {
    if (!h.length) return h;
    setFuture((f) => [...f.slice(-19), tree]);
    setTree(h[h.length - 1]);
    return h.slice(0, -1);
  });
  const redo = () => setFuture((f) => {
    if (!f.length) return f;
    setHistory((h) => [...h.slice(-19), tree]);
    setTree(f[f.length - 1]);
    return f.slice(0, -1);
  });

  const updateBlock = (id: string, patch: Partial<Block>) => withHistory((t) => updateBlockById(t, id, patch));

  // Copy/Paste style — a same-type-only clipboard for one block's style, scoped to this browser
  // tab (sessionStorage), never written to the page itself.
  const copyStyle = () => {
    if (!selected) return;
    try { sessionStorage.setItem(COPIED_STYLE_KEY, JSON.stringify({ type: selected.type, style: selected.style })); toast.success('স্টাইল কপি হয়েছে'); } catch { /* storage may be blocked */ }
  };
  const copiedStyleMatches = (): boolean => {
    if (!selected) return false;
    try {
      const raw = sessionStorage.getItem(COPIED_STYLE_KEY); if (!raw) return false;
      return (JSON.parse(raw) as { type: BlockType })?.type === selected.type;
    } catch { return false; }
  };
  const pasteStyle = () => {
    if (!selected) return;
    try {
      const raw = sessionStorage.getItem(COPIED_STYLE_KEY); if (!raw) return;
      const parsed = JSON.parse(raw) as { type: BlockType; style: Block['style'] };
      if (parsed.type !== selected.type) return;
      updateBlock(selected.id, { style: JSON.parse(JSON.stringify(parsed.style)) });
      toast.success('স্টাইল পেস্ট হয়েছে');
    } catch { /* malformed clipboard — ignore */ }
  };

  // Per-block "Rewrite with AI" — reuses the existing AI Builder's budget/daily-limit gating and
  // usage logging (via LandingAi::rewrite, same gate as the full-page generator) to touch only the
  // named text fields of the selected block.
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const runAiRewrite = async (instruction: string) => {
    if (!selected) return;
    const keys = AI_REWRITABLE_FIELDS[selected.type] || [];
    const fields: Record<string, string> = {};
    for (const k of keys) { const v = (selected.props as any)[k]; if (typeof v === 'string' && v.trim()) fields[k] = v; }
    if (!Object.keys(fields).length) { toast.error('এই ব্লকে পুনর্লিখনের মতো কোনো লেখা নেই'); return; }
    setAiBusy(true);
    try {
      const r = await aiFn('rewrite', { fields, instruction });
      updateBlock(selected.id, { props: { ...selected.props, ...r.fields } });
      toast.success('লেখা আপডেট হয়েছে — প্রয়োজনে Undo করুন');
    } catch (e: any) {
      toast.error(e?.message || 'রিরাইট করা যায়নি');
    } finally { setAiBusy(false); }
  };
  // AI-assisted SEO fields (ধাপ ৭/Phase 7) — reuses the exact same budget-gated `rewrite` action
  // as the per-block "Rewrite with AI" bar above; there is no separate backend action for this.
  // `rewrite` only ever rewrites fields you hand it, so we seed seo_title/seo_description with the
  // page's own existing text (hero heading/subheading, falling back to any other block's visible
  // text via flattenTree) and ask the model to turn that into search-engine meta copy — the model
  // still never invents facts, chooses block types, or writes anything but these two plain strings.
  const [seoAiBusy, setSeoAiBusy] = useState(false);
  const aiFillSeo = async () => {
    const flat = flattenTree(tree);
    const hero = flat.find((b) => b.type === 'hero');
    const titleSeed = (hero?.props.heading as string) || title || '';
    const descSeed = (hero?.props.subheading as string)
      || flat.map((b) => [b.props.text, b.props.heading].filter((v) => typeof v === 'string' && v.trim()).join(' — ')).find((s) => s)
      || titleSeed;
    if (!titleSeed.trim() && !descSeed.trim()) { toast.error('প্রথমে পেজে কিছু লেখা যোগ করুন (যেমন হিরো হেডিং), তারপর AI দিয়ে SEO লিখুন'); return; }
    setSeoAiBusy(true);
    try {
      const r = await aiFn('rewrite', {
        fields: { seo_title: titleSeed || descSeed, seo_description: descSeed || titleSeed },
        instruction: 'এই পেজের মূল বিষয়বস্তু থেকে সার্চ ইঞ্জিনের (Google) জন্য একটা আকর্ষণীয় ও নির্ভুল মেটা টাইটেল (৬০ অক্ষরের কম) ও মেটা বর্ণনা (১৫০ অক্ষরের কম) বানাও। নতুন কোনো তথ্য, সংখ্যা বা দাবি যোগ কোরো না।',
      });
      if (r.fields?.seo_title) setSeoTitle(r.fields.seo_title);
      if (r.fields?.seo_description) setSeoDescription(r.fields.seo_description);
      toast.success('SEO টাইটেল ও বর্ণনা বসানো হয়েছে — Save করতে ভুলবেন না');
    } catch (e: any) {
      toast.error(e?.message || 'SEO লেখা যায়নি');
    } finally { setSeoAiBusy(false); }
  };
  const addBlock = (type: BlockType) => { const b = defaultBlock(type); withHistory((t) => [...t, b]); setSelectedId(b.id); };
  // Insert a newly-dragged block type at a specific position -- top-level, or inside a specific
  // column/tab (`loc`) -- rather than always appending to the top of the tree. Matches dragging a
  // widget from the palette onto the canvas, at any nesting level. A container type (columns/tabs)
  // dropped onto a nested location is silently rejected (see blockTree.insertBlockAt) since
  // containers cannot nest inside containers.
  const insertBlockAt = (type: BlockType, loc: Location, beforeId: string | null) => {
    const b = defaultBlock(type);
    withHistory((t) => treeInsertBlockAt(t, loc, b, beforeId));
    setSelectedId(b.id);
  };
  // "My blocks" — save the currently-selected block (including its full nested subtree, if it's a
  // columns/tabs container) as a reusable section; insert a saved one onto this (or any other) page.
  const saveSelectedAsMyBlock = async () => {
    if (!selected) return;
    const name = window.prompt('এই ব্লকটি কোন নামে সংরক্ষণ করতে চান?', BLOCK_LABELS[selected.type]);
    if (!name || !name.trim()) return;
    try {
      await fn('block_save', { name: name.trim(), blocks: [selected] });
      await loadMyBlocks();
      toast.success('My blocks লাইব্রেরিতে সংরক্ষিত হয়েছে');
    } catch (e: any) {
      toast.error(e?.message || 'সংরক্ষণ করা যায়নি');
    }
  };
  const insertMyBlock = (item: { blocks: Block[] }) => {
    const clones = item.blocks.map(cloneBlockWithNewIds);
    if (!clones.length) return;
    withHistory((t) => [...t, ...clones]);
    setSelectedId(clones[0].id);
  };
  const deleteMyBlock = async (id: string) => {
    if (!window.confirm('My blocks লাইব্রেরি থেকে এই ব্লকটি স্থায়ীভাবে মুছে ফেলতে চান?')) return;
    try {
      await fn('block_delete', { id });
      setMyBlocks((bs) => bs.filter((b) => b.id !== id));
    } catch (e: any) {
      toast.error(e?.message || 'মুছে ফেলা যায়নি');
    }
  };
  // "Start over with a template" — replaces the whole current tree (not just appends), so it's
  // gated behind a confirm and still goes through withHistory, meaning a mistaken pick is one
  // Undo away from being reverted, same as every other tree mutation here.
  const applyTemplatePreset = (t: { name: string; tree: Block[] }) => {
    if (!window.confirm(`বর্তমান পেজের সব ব্লক সরিয়ে "${t.name}" টেমপ্লেট দিয়ে শুরু করতে চান? (Undo দিয়ে ফিরিয়ে আনা যাবে)`)) return;
    withHistory(() => t.tree.map(cloneBlockWithNewIds));
    setSelectedId(null);
    setPresetPickerOpen(false);
  };
  const duplicateBlock = (id: string) => withHistory((t) => duplicateBlockById(t, id));
  const removeBlock = (id: string) => { withHistory((t) => removeBlockById(t, id)[0]); if (selectedId === id) setSelectedId(null); };
  // Move an existing block (wherever it currently lives) to just before `beforeId` at `toLoc` --
  // covers a same-level reorder, promoting a nested block back to the top, demoting a top-level
  // block into a column/tab, and moving directly between two different columns/tabs.
  const moveBlock = (id: string, toLoc: Location, beforeId: string | null) => withHistory((t) => moveBlockTo(t, id, toLoc, beforeId));

  const save = async (publish?: 'publish' | 'unpublish') => {
    setSaving(true);
    try {
      await fn('update', {
        id: pageId, title, tree, theme, combo_price: comboPrice === '' ? null : Number(comboPrice),
        seo_title: seoTitle || null, seo_description: seoDescription || null, og_image: ogImage || null, noindex,
        mode, custom_html: customHtml || null, custom_css: customCss || null,
      });
      await fn('set_products', { id: pageId, products: products.map((p, i) => ({ product_id: p.product_id, quantity: p.quantity, display_price: p.display_price, sort_order: i })) });
      if (publish) { const r = await fn(publish, { id: pageId }); setStatus(r.page.status); }
    } catch (e: any) {
      alert(e?.message || 'Could not save');
    } finally { setSaving(false); }
  };

  // Pre-publish audit (ধাপ ৯-এর অডিট, এখানে প্রয়োগ করা হলো): blocking issues stop a publish outright
  // (no product attached, or no order-form anywhere on the page — via flattenTree, so one buried
  // inside a column/tab still counts — makes the published page genuinely unsellable); warnings
  // (empty SEO title/description, an image with no alt text) don't block, just prompt a confirm, since
  // they hurt discoverability/accessibility but not the page's basic function.
  const auditPage = (): { blocking: string[]; warnings: string[] } => {
    const blocking: string[] = [];
    const warnings: string[] = [];
    const flat = flattenTree(tree);
    if (!products.length) blocking.push('কোনো প্রোডাক্ট যুক্ত করা হয়নি');
    // In custom-HTML mode the order form is auto-injected below the pasted HTML on the public
    // page (see LandingPageRenderer's html-mode branch) -- there's no tree block to check for.
    if (mode === 'builder' && !flat.some((b) => b.type === 'orderform')) blocking.push('পেজে কোনো অর্ডার ফর্ম ব্লক নেই');
    if (mode === 'html' && !customHtml.trim()) blocking.push('কোনো কাস্টম HTML লেখা হয়নি');
    if (!seoTitle.trim()) warnings.push('SEO টাইটেল খালি — ফেসবুক/গুগলে শেয়ার করলে পেজের টাইটেল দেখাবে');
    if (!seoDescription.trim()) warnings.push('SEO বর্ণনা খালি');
    const imagesNoAlt = flat.filter((b) => b.type === 'image' && !String(b.props?.alt || '').trim()).length;
    if (imagesNoAlt > 0) warnings.push(`${imagesNoAlt}টি ছবিতে Alt text নেই (অ্যাক্সেসিবিলিটি/SEO-র জন্য ভালো)`);
    return { blocking, warnings };
  };

  const publishWithAudit = () => {
    const { blocking, warnings } = auditPage();
    if (blocking.length) { alert('পাবলিশ করা যাচ্ছে না:\n\n- ' + blocking.join('\n- ')); return; }
    if (warnings.length && !window.confirm('কিছু বিষয় অসম্পূর্ণ, তবুও পাবলিশ করতে চান?\n\n- ' + warnings.join('\n- '))) return;
    save('publish');
  };

  // History / revisions panel — Phase 1 already built the full backend (revisions/revision/revision_restore,
  // hash-deduped, capped at 30/page). This wires a minimal list+restore UI to it for the first time.
  const openHistory = async () => {
    setHistoryOpen(true);
    setHistoryBusy(true);
    try { const r = await fn('revisions', { id: pageId }); setRevisions(r.revisions || []); }
    catch (e: any) { toast.error(e?.message || 'হিস্ট্রি লোড করা যায়নি'); }
    finally { setHistoryBusy(false); }
  };
  const restoreRevision = async (revisionId: string) => {
    if (!window.confirm('এই ভার্সনে ফিরে যেতে চান? বর্তমান অবস্থাও হিস্ট্রিতে থেকে যাবে, পরে চাইলে আবার ফিরে আসা যাবে।')) return;
    setHistoryBusy(true);
    try {
      const r = await fn('revision_restore', { id: revisionId });
      withHistory(() => r.page.tree || []);
      setTheme(r.page.theme || {});
      setComboPrice(r.page.combo_price != null ? String(r.page.combo_price) : '');
      setMode(r.page.mode === 'html' ? 'html' : 'builder');
      setCustomHtml(r.page.custom_html || '');
      setCustomCss(r.page.custom_css || '');
      setSelectedId(null);
      setHistoryOpen(false);
      toast.success('পুরনো ভার্সন ফিরিয়ে আনা হয়েছে — এখনো Save/Publish করা হয়নি, Undo করে বাতিলও করা যাবে');
    } catch (e: any) {
      toast.error(e?.message || 'রিস্টোর করা যায়নি');
    } finally { setHistoryBusy(false); }
  };

  // Unified edit-hooks object consumed by the shared LandingPageRenderer (built in Phase 3) so the
  // canvas below is a single live, editable instance of the exact same renderer the public page uses
  // -- not a second, parallel block-list UI. Selection/duplicate/delete/move-up/down/inline-text-edit
  // and drag-and-drop (including into/out of/between nested columns and tabs) all resolve through
  // blockTree's location-agnostic helpers, so a nested block behaves identically to a top-level one.
  const editHooks: LandingPageEditHooks = {
    selectedId,
    onSelect: setSelectedId,
    onAction: (id, action) => {
      if (action === 'duplicate') duplicateBlock(id);
      else if (action === 'delete') removeBlock(id);
      else if (action === 'moveUp') withHistory((t) => moveBlockUp(t, id));
      else if (action === 'moveDown') withHistory((t) => moveBlockDown(t, id));
    },
    onTextChange: (id, field, value) => {
      const b = findBlock(tree, id);
      if (!b) return;
      updateBlock(id, { props: { ...b.props, [field]: value } });
    },
    dragId,
    dragActive: !!dragId || !!dragNewType,
    onDragStart: setDragId,
    onDragEnd: () => setDragId(null),
    // Drop so the dragged block/new-type lands immediately before `targetId`, at whatever
    // container targetId itself currently lives in (top-level or nested) -- locateBlock resolves
    // that location generically, so this one handler covers every drop target the renderer offers.
    onDropBefore: (targetId) => {
      const toLoc = locateBlock(tree, targetId) ?? { level: 'top' as const };
      if (dragNewType) { insertBlockAt(dragNewType, toLoc, targetId); setDragNewType(null); }
      else if (dragId) { moveBlock(dragId, toLoc, targetId); setDragId(null); }
    },
    onDropAtEnd: (containerId, key, index) => {
      const loc: Location = { level: 'nested', containerId, key, index };
      if (dragNewType) { insertBlockAt(dragNewType, loc, null); setDragNewType(null); }
      else if (dragId) { moveBlock(dragId, loc, null); setDragId(null); }
    },
  };

  // Keyboard shortcuts (Ctrl/Cmd+S save, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, Delete
  // removes the selected block) — kept via refs so the single listener never needs re-binding on
  // every render while still always calling the latest save/undo/redo/removeBlock closures.
  const liveRef = useRef({ save, undo, redo, selectedId: null as string | null, removeBlock: (_id: string) => {} });
  liveRef.current.save = save; liveRef.current.undo = undo; liveRef.current.redo = redo; liveRef.current.selectedId = selectedId; liveRef.current.removeBlock = removeBlock;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); liveRef.current.save(); return; }
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? liveRef.current.redo() : liveRef.current.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); liveRef.current.redo(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && liveRef.current.selectedId) { e.preventDefault(); liveRef.current.removeBlock(liveRef.current.selectedId); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading || !data) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <Button variant="ghost" size="sm" onClick={onBack}>← Back</Button>
        <Input className="max-w-xs" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Page title" />
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{status === 'published' ? 'Published' : 'Draft'}</span>
        <a href={`/lp/${data.page.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary"><ExternalLink className="h-3 w-3" />/lp/{data.page.slug}</a>
        <Button size="sm" variant="ghost" disabled={!history.length} onClick={undo} title="Ctrl+Z"><Undo2 className="mr-1 h-3.5 w-3.5" />Undo</Button>
        <Button size="sm" variant="ghost" disabled={!future.length} onClick={redo} title="Ctrl+Shift+Z"><Redo2 className="mr-1 h-3.5 w-3.5" />Redo</Button>
        <Button size="sm" variant="ghost" onClick={openHistory}><History className="mr-1 h-3.5 w-3.5" />History</Button>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={saving} onClick={() => save()}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save draft'}</Button>
          {status === 'published'
            ? <Button size="sm" variant="secondary" disabled={saving} onClick={() => save('unpublish')}>Unpublish</Button>
            : <Button size="sm" disabled={saving} onClick={publishWithAudit}>Publish</Button>}
        </div>
      </div>

      {historyOpen && (
        <div className="rounded-lg border bg-card p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold"><History className="h-4 w-4" />ভার্সন হিস্ট্রি</p>
            <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(false)}>বন্ধ করুন</Button>
          </div>
          {historyBusy ? (
            <div className="flex justify-center p-4"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : revisions.length ? (
            <div className="max-h-64 space-y-1 overflow-auto">
              {revisions.map((r, i) => (
                <div key={r.id} className="flex items-center justify-between rounded border p-2 text-xs">
                  <div>
                    <span className="font-medium">{i === 0 ? 'সর্বশেষ' : `${i + 1} আগের ভার্সন`}</span>
                    <span className="ml-2 text-muted-foreground">{new Date(r.created_at).toLocaleString('bn-BD')}</span>
                    <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5">{r.status === 'published' ? 'Published' : 'Draft'}</span>
                  </div>
                  <Button size="sm" variant="outline" className="h-7" disabled={historyBusy} onClick={() => restoreRevision(r.id)}>
                    <RotateCcw className="mr-1 h-3 w-3" />Restore
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">এখনো কোনো পুরনো ভার্সন সংরক্ষিত হয়নি।</p>
          )}
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[220px_1fr_300px]">
        {/* Add block sidebar */}
        <div className="space-y-1 rounded-lg border p-2">
          {/* Zabely parity (ধাপ ৩২+): Add/Layers tab switcher, mirroring Zabely's own editor tab
              bar's Add/Layers pair. Only the block-adding section below (template preset, the
              palette, My blocks) swaps for the Layers tree -- Products/Theme/SEO/Advanced stay
              always visible beneath, since they aren't about navigating existing blocks. */}
          <div className="mb-2 flex gap-1 rounded-md bg-muted p-0.5">
            <button type="button" className={`flex-1 rounded px-2 py-1 text-xs font-medium ${leftTab === 'add' ? 'bg-background shadow-sm' : 'text-muted-foreground'}`} onClick={() => setLeftTab('add')}>Add</button>
            <button type="button" className={`flex-1 rounded px-2 py-1 text-xs font-medium ${leftTab === 'layers' ? 'bg-background shadow-sm' : 'text-muted-foreground'}`} onClick={() => setLeftTab('layers')}>Layers</button>
          </div>
          {leftTab === 'layers' ? (
            <LayersPanel
              tree={tree}
              selectedId={selectedId}
              onSelect={(id) => { setSelectedId(id); scrollBlockIntoView(id); }}
              onRemove={removeBlock}
            />
          ) : (
          <>
          {/* Phase 6 (ধাপ ৬ "preset helper"): reset an EXISTING page's content from a template —
              previously templates could only be applied when creating a brand-new page. */}
          {!!templates.length && (
            <div className="mb-2">
              {presetPickerOpen ? (
                <div className="space-y-1 rounded-md border bg-muted/30 p-1.5">
                  <p className="px-0.5 text-[11px] font-medium text-muted-foreground">একটি টেমপ্লেট বেছে নিন — বর্তমান সব ব্লক বদলে যাবে:</p>
                  <div className="max-h-40 space-y-1 overflow-auto">
                    {templates.map((t) => (
                      <button key={t.id} type="button" onClick={() => applyTemplatePreset(t)} className="block w-full truncate rounded px-1.5 py-1 text-left text-xs hover:bg-muted">{t.name}</button>
                    ))}
                  </div>
                  <Button type="button" size="sm" variant="ghost" className="h-6 w-full text-xs" onClick={() => setPresetPickerOpen(false)}>বাতিল</Button>
                </div>
              ) : (
                <Button type="button" size="sm" variant="outline" className="w-full justify-start text-xs" onClick={() => setPresetPickerOpen(true)}>
                  টেমপ্লেট দিয়ে আবার শুরু করুন…
                </Button>
              )}
            </div>
          )}
          <p className="mb-1 px-1 text-xs font-semibold uppercase text-muted-foreground">Add block</p>
          {BLOCK_GROUPS.map((group) => (
            <div key={group.label} className="mb-2">
              <p className="mb-1 mt-2 px-1 text-[10px] font-bold tracking-wider text-muted-foreground/70">{group.label}</p>
              {group.types.map((t) => (
                <Button
                  key={t}
                  variant="outline"
                  size="sm"
                  draggable
                  onDragStart={(e) => { setDragNewType(t); e.dataTransfer.effectAllowed = 'copy'; }}
                  onDragEnd={() => setDragNewType(null)}
                  className="w-full cursor-grab justify-start active:cursor-grabbing"
                  onClick={() => addBlock(t)}
                ><Plus className="mr-1 h-3 w-3" />{BLOCK_LABELS[t]}</Button>
              ))}
            </div>
          ))}
          <p className="px-1 text-[11px] text-muted-foreground">ক্লিক করলে শেষে যোগ হবে, অথবা টেনে এনে পেজের নির্দিষ্ট জায়গায় ছেড়ে দিন।</p>

          {/* "My blocks" — Phase 1/ধাপ ২৩ built the backend (blocks_list/block_save/block_delete);
              this is its first frontend surface (Phase 6/ধাপ ৬). Saving happens next to Copy/Paste
              style in the Settings panel (below); this is where a saved one gets browsed/inserted. */}
          <p className="mb-1 mt-4 px-1 text-xs font-semibold uppercase text-muted-foreground">My blocks</p>
          {myBlocksLoading ? (
            <p className="px-1 text-[11px] text-muted-foreground">লোড হচ্ছে…</p>
          ) : myBlocks.length ? (
            <div className="space-y-1">
              {myBlocks.map((mb) => (
                <div key={mb.id} className="flex items-center gap-1 rounded border p-1.5">
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-xs" title="পেজে যোগ করুন" onClick={() => insertMyBlock(mb)}>{mb.name}</button>
                  <button type="button" title="লাইব্রেরি থেকে মুছুন" onClick={() => deleteMyBlock(mb.id)}><Trash2 className="h-3 w-3 text-destructive" /></button>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-1 text-[11px] text-muted-foreground">কোনো ব্লক সংরক্ষণ করা নেই। একটি ব্লক সিলেক্ট করে "My block হিসেবে সংরক্ষণ করুন" চাপুন।</p>
          )}
          </>
          )}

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

          <p className="mb-1 mt-4 px-1 text-xs font-semibold uppercase text-muted-foreground">Theme font</p>
          {/* Phase 6 (ধাপ ৬ — hosted Bangla fonts): `theme.font` (THEME_TOKEN_LABELS already called
              it "Font") existed in the data model since Phase 2 but had no editor here, AND the
              renderer never applied it to anything -- picking a page-wide default did nothing at
              all. Both are fixed now: this picker sets it, and LandingPageRenderer's `.lp-root`
              applies it (inherited by every block that doesn't set its own fontFamily override). */}
          <select className="mb-3 w-full rounded-md border px-2 py-1.5 text-sm" value={theme.font || ''} onChange={(e) => setTheme((t) => ({ ...t, font: e.target.value || undefined }))}>
            {FONT_STACKS.map(([stack, label]) => <option key={stack} value={stack}>{label}</option>)}
          </select>

          <p className="mb-1 mt-4 px-1 text-xs font-semibold uppercase text-muted-foreground">Theme colours</p>
          <p className="px-1 text-[11px] text-muted-foreground">একবার সেট করুন, যেকোনো ব্লকের স্টাইলে এখান থেকে এক ক্লিকে প্রয়োগ করুন।</p>
          <div className="grid grid-cols-2 gap-1.5 px-1">
            {/* Colour-only tokens — `radius`/`dark` (the other Phase 2 non-colour additions) still
                have no editor here (out of this pass's scope; `font` above is now handled). */}
            {THEME_COLOR_TOKEN_KEYS.map((k) => (
              <label key={k} className="flex items-center gap-1 text-[11px]">
                <Input type="color" className="h-7 w-9 p-0.5" value={theme[k] || '#000000'} onChange={(e) => setTheme((t) => ({ ...t, [k]: e.target.value }))} />
                {THEME_TOKEN_LABELS[k]}
              </label>
            ))}
          </div>

          {/* SEO — Phase 4 already built full backend support (SSR <title>/<meta>/OG tags on the
              real public page, since Facebook/WhatsApp crawlers don't run JS); this is the first UI
              surfacing those fields for editing. */}
          <div className="mb-1 mt-4 flex items-center justify-between px-1">
            <p className="text-xs font-semibold uppercase text-muted-foreground">SEO</p>
            <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px]" disabled={seoAiBusy} onClick={aiFillSeo} title="পেজের কনটেন্ট থেকে AI দিয়ে SEO টাইটেল ও বর্ণনা বানান">
              {seoAiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} AI
            </Button>
          </div>
          <div className="space-y-1.5 px-1">
            <Input className="h-8 text-xs" placeholder="SEO টাইটেল (খালি রাখলে পেজ টাইটেল ব্যবহার হবে)" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} maxLength={200} />
            <Textarea className="text-xs" placeholder="SEO বর্ণনা (মেটা ডেসক্রিপশন)" value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} rows={2} maxLength={500} />
            <Input className="h-8 text-xs" placeholder="OG image URL (শেয়ার করলে যে ছবি দেখাবে)" value={ogImage} onChange={(e) => setOgImage(e.target.value)} maxLength={500} />
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <input type="checkbox" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />
              সার্চ ইঞ্জিনে ইনডেক্স হবে না (noindex)
            </label>
          </div>

        {/* Advanced stays INSIDE the "Add block sidebar" column (closed below, together with that
            column's own outer div), stacked under Theme/SEO like every other panel here -- the
            grid below is only 3 columns wide (220px_1fr_300px), so this must not become a stray
            4th sibling of that column. */}
        {/* Advanced — Zabely parity (ধাপ ৩২+): page-scoped Custom CSS + full custom-HTML mode.
            Both were real, previously-flagged gaps (Zabely's "Page" tab has a Custom CSS textarea
            and a "Paste your own HTML instead" toggle; Aziz Bazar's builder had neither). Kept
            purely additive -- a page with mode left at 'builder' (every existing page) renders
            exactly as before; only flipping the toggle below changes anything. */}
        <div className="mb-1 mt-4 space-y-2 rounded-lg border p-2">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Advanced</p>
          <div className="space-y-1">
            <p className="text-[11px] font-medium">Custom CSS (advanced)</p>
            <Textarea
              className="font-mono text-[11px]"
              placeholder=".lp h1 { letter-spacing: -1px }"
              rows={4}
              spellCheck={false}
              value={customCss}
              onChange={(e) => setCustomCss(e.target.value)}
            />
            <p className="text-[10px] text-muted-foreground">শুধু এই পেজেই প্রযোজ্য। স্ক্রিপ্ট/ইমপোর্ট সেভ করার সময় বাদ দেওয়া হয়।</p>
          </div>
          <div className="space-y-1 border-t pt-2">
            <label className="flex items-center justify-between text-[11px] font-medium">
              নিজের HTML পেস্ট করুন (বিল্ডারের বদলে)
              <input
                type="checkbox"
                checked={mode === 'html'}
                onChange={(e) => {
                  const on = e.target.checked;
                  setMode(on ? 'html' : 'builder');
                  if (on && !customHtml) {
                    setCustomHtml('<section style="font-family:sans-serif;padding:48px 20px;text-align:center"><h1>আপনার হেডলাইন</h1><p>যেকোনো AI টুল দিয়ে বানানো পেজের HTML এখানে পেস্ট করুন।</p><a href="#order" data-order style="display:inline-block;background:#16a34a;color:#fff;padding:14px 28px;border-radius:12px;text-decoration:none">অর্ডার করুন</a></section>');
                  }
                }}
              />
            </label>
            {mode === 'html' && (
              <>
                <Textarea
                  className="font-mono text-[11px]"
                  rows={14}
                  spellCheck={false}
                  value={customHtml}
                  onChange={(e) => setCustomHtml(e.target.value)}
                />
                <p className="text-[10px] text-muted-foreground">
                  যেকোনো AI টুল দিয়ে বানানো পুরো পেজ পেস্ট করুন। এটা একটা সেফ ফ্রেমে চলে; নিচে অর্ডার ফর্ম
                  স্বয়ংক্রিয়ভাবে যুক্ত হয়ে যাবে। <code>data-order</code> অ্যাট্রিবিউট বা <code>#order</code>
                  লিংকযুক্ত বাটন ক্লিক করলে সরাসরি অর্ডার ফর্মে স্ক্রল হবে।
                </p>
              </>
            )}
          </div>
        </div>
        </div>

        {/* Canvas — a single live, directly-editable instance of the same LandingPageRenderer the
            public page uses (wrapped in DevicePreviewFrame for a genuine per-breakpoint preview),
            not a separate block-list UI plus a second read-only preview. Click a block to select it,
            click text to edit it in place, drag to reorder (including into/out of/between nested
            columns and tabs) -- all via the editHooks object built above. */}
        {mode === 'html' ? (
          // Zabely parity: in custom-HTML mode the canvas becomes the raw-HTML editor itself --
          // there is no live block canvas to show (the block tree underneath is simply unused
          // while this mode is on), matching Zabely's own editor exactly ("Save, then press View
          // to see it live with the order form under it").
          <div className="min-w-0 space-y-2 overflow-auto rounded-lg border bg-background p-3">
            <p className="text-sm font-semibold">Custom HTML page</p>
            <Textarea value={customHtml} onChange={(e) => setCustomHtml(e.target.value)} rows={26} className="font-mono text-xs" spellCheck={false} />
            <p className="text-xs text-muted-foreground">Save করুন, তারপর View চাপলে নিচে অর্ডার ফর্মসহ লাইভ দেখতে পাবেন। বিল্ডারে ফিরতে বাম পাশের "Advanced" সেকশনে "নিজের HTML পেস্ট করুন" বন্ধ করে দিন।</p>
          </div>
        ) : (
        <div className="min-w-0 space-y-2 overflow-auto rounded-lg border bg-muted/20 p-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-xs font-semibold text-muted-foreground">ক্যানভাস — ক্লিক করে সিলেক্ট করুন, টেক্সটে ক্লিক করে সরাসরি লিখুন, টেনে এনে সাজান</p>
            <div className="flex gap-1">
              {(Object.keys(PREVIEW_DEVICES) as PreviewDevice[]).map((d) => {
                const Icon = PREVIEW_DEVICES[d].icon;
                return (
                  <Button key={d} type="button" size="sm" variant={previewDevice === d ? 'default' : 'outline'} className="h-7 px-2" title={PREVIEW_DEVICES[d].label} onClick={() => setPreviewDevice(d)}>
                    <Icon className="h-3.5 w-3.5" />
                  </Button>
                );
              })}
            </div>
          </div>
          {/* The renderer's own `.lp-root` wrapper already calls edit.onSelect(null) on an empty-canvas
              click (see LandingPageRenderer) -- that's inside the iframe DevicePreviewFrame portals
              into, so deselection works correctly even though iframe clicks don't bubble out to here. */}
          <div className="mx-auto w-fit" ref={canvasWrapRef}>
            <DevicePreviewFrame width={PREVIEW_DEVICES[previewDevice].width} height={PREVIEW_DEVICES[previewDevice].height}>
              <LandingPageRenderer tree={tree} products={previewProducts} comboPrice={comboPrice === '' ? null : Number(comboPrice)} slug={data.page.slug} theme={theme} edit={editHooks} />
            </DevicePreviewFrame>
          </div>
          {/* Top-level "append at end" drop zone -- outside the shared renderer (which only offers
              onDropBefore an existing block, or onDropAtEnd inside a specific nested container), so
              this is the one place a brand-new block or a promoted-out nested block can be dropped
              past the very last top-level block. */}
          <div
            onDragOver={(e) => { if (dragNewType || dragId) { e.preventDefault(); e.dataTransfer.dropEffect = dragNewType ? 'copy' : 'move'; } }}
            onDrop={() => {
              if (dragNewType) { insertBlockAt(dragNewType, { level: 'top' }, null); setDragNewType(null); }
              else if (dragId) { moveBlock(dragId, { level: 'top' }, null); }
              setDragId(null);
            }}
            className={`rounded-md border border-dashed p-2 text-center text-xs text-muted-foreground ${dragNewType || dragId ? 'border-primary bg-primary/5' : ''}`}
          >
            + এখানে টেনে এনে শেষে যোগ করুন
          </div>
        </div>
        )}

        {/* Settings panel */}
        <div className="space-y-3 overflow-auto rounded-lg border p-3">
          {selected ? (
            <>
              <p className="text-sm font-semibold">
                {BLOCK_LABELS[selected.type]}
                {selectedLoc?.level === 'nested' && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">নেস্টেড</span>}
              </p>

              {!!(AI_REWRITABLE_FIELDS[selected.type] || []).length && (
                <div className="space-y-1.5 rounded-lg border bg-primary/5 p-2">
                  <p className="flex items-center gap-1 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" />Rewrite with AI</p>
                  <div className="flex flex-wrap gap-1">
                    {AI_PRESETS.map((p) => (
                      <Button key={p} type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={aiBusy} onClick={() => runAiRewrite(p)}>{p}</Button>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    <Input className="h-7 text-xs" placeholder="নিজের মতো নির্দেশনা লিখুন…" value={aiInstruction} onChange={(e) => setAiInstruction(e.target.value)} />
                    <Button type="button" size="sm" className="h-7 px-2" disabled={aiBusy || !aiInstruction.trim()} onClick={() => runAiRewrite(aiInstruction)}>
                      {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Go'}
                    </Button>
                  </div>
                </div>
              )}

              <ContentFields block={selected} onChange={(props) => updateBlock(selected.id, { props })} />
              <Tabs value={breakpoint} onValueChange={(v) => setBreakpoint(v as any)}>
                <TabsList className="w-full">
                  <TabsTrigger value="base" className="flex-1 text-xs"><Smartphone className="mr-1 h-3 w-3" />Mobile</TabsTrigger>
                  <TabsTrigger value="tablet" className="flex-1 text-xs"><Tablet className="mr-1 h-3 w-3" />Tablet</TabsTrigger>
                  <TabsTrigger value="desktop" className="flex-1 text-xs"><Monitor className="mr-1 h-3 w-3" />Desktop</TabsTrigger>
                </TabsList>
              </Tabs>
              <p className="-mt-1.5 px-0.5 text-[10px] text-muted-foreground">{BREAKPOINT_RANGES[breakpoint]}</p>
              <div className="flex gap-1">
                <Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-xs" onClick={copyStyle}><Clipboard className="mr-1 h-3 w-3" />Copy style</Button>
                <Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-xs" disabled={!copiedStyleMatches()} onClick={pasteStyle} title={copiedStyleMatches() ? '' : 'একই ধরনের ব্লক থেকে স্টাইল কপি করলে এখানে পেস্ট করা যাবে'}>
                  <ClipboardPaste className="mr-1 h-3 w-3" />Paste
                </Button>
              </div>
              <StyleFields block={selected} breakpoint={breakpoint} theme={theme} onChange={(style) => updateBlock(selected.id, { style })} />
              <Button type="button" size="sm" variant="outline" className="h-7 w-full text-xs" onClick={saveSelectedAsMyBlock}>
                <Plus className="mr-1 h-3 w-3" />My block হিসেবে সংরক্ষণ করুন
              </Button>
            </>
          ) : <p className="text-sm text-muted-foreground">একটি ব্লক সিলেক্ট করুন এডিট করতে।</p>}
        </div>
      </div>
    </div>
  );
}
