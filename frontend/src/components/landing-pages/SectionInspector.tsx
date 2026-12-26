// The Settings panel, ported in spirit from Zabely's own Inspector.tsx (354 lines there). Shows a
// Content/Style tab switcher for whatever is selected on the canvas -- a widget (Content = its own
// 31-type-specific props, via ContentFields below), or a section/column (Content = layout: a
// section's max width/column gap/mobile reverse order/column-count-and-width presets, a column's
// vertical align and its own width on the current device). Style is universal across all three
// (color, background image/blur/overlay/parallax, font/line-height/letter-spacing, spacing, border,
// shadow, gradient, min height/opacity/hide, accent/accentText/surface color overrides, entrance/
// endless/hover motion effects, staggering a widget's own children in one by one), via the
// already-tested patchSectionStyleFor/effectiveSectionStyle ops (sectionOps.ts), applied to the
// currently-previewed device exactly like the device switcher above this panel already drives the
// canvas itself. Every SectionStyle field SectionPageRenderer.tsx reads now has a control here. Two
// fields are conditional on what's selected: "Decorative background" (`deco`) only for a section
// (see SectionPageRenderer's CSS comment for why its colors are Aziz Bazar's own theme tokens rather
// than a straight copy of Zabely's hardcoded brand hex), and image shape/items-per-row/icon-position
// (`ratio`/`cols`/`layout`) only for the widget types that actually read them, same gating Zabely's
// own Inspector.tsx uses.
import { useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { isImageSizeOk } from '@/lib/file-size';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import MediaLibraryModal from '../admin/MediaLibraryModal';
import { effectiveSectionStyle } from './sectionOps';
import type { Section, SectionColumn, SectionDevice, SectionPageContent, SectionStyle, SectionWidget } from './sectionModel';
import { findSectionColumn, findSectionWidget, WIDGET_LABELS } from './sectionModel';
import { SECTION_FONT_OPTIONS } from './sectionFonts';

export interface SectionInspectorProps {
  content: SectionPageContent;
  selectedId: string | null;
  /** Commits a single prop of the given widget -- a thin wrapper over setSectionProps, so `value`
   *  can be a number (a spacer's height) as well as the strings every other field here uses. */
  onProp: (widgetId: string, path: string, value: unknown) => void;
  /** Commits a Style-tab patch for the given node (widget, column or section), for one device -- a
   *  thin wrapper over patchSectionStyleFor. Optional so existing callers/tests that only exercise
   *  the Content tab need no change; the Style tab itself only renders once this is provided. */
  onStyle?: (nodeId: string, patch: Partial<SectionStyle>, device: SectionDevice) => void;
  /** Which device's style the Style tab edits (desktop edits the base style; tablet/mobile edit
   *  that device's own override). Defaults to 'desktop' when omitted. */
  device?: SectionDevice;
  /** Commits a plain top-level field of a selected section or column (maxW/gap/reverseM, valign) --
   *  a thin wrapper over patchSectionNode. Optional, same reasoning as onStyle: without it, selecting
   *  a section/column still shows the existing "not editable here yet" placeholder on the Content tab. */
  onNodeField?: (nodeId: string, patch: Record<string, unknown>) => void;
  /** Re-spreads a selected section's columns to a new set of 12-grid spans -- a thin wrapper over
   *  setColumnSpans. The only column-count-changing op exposed here; everything else a column needs
   *  (vertical align, its own width once the section has its columns) goes through onNodeField/onStyle. */
  onSetSpans?: (sectionId: string, spans: number[]) => void;
}

const muted = 'text-xs text-muted-foreground';
const input = 'w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm';
const checkboxLabel = 'flex items-center gap-1.5 text-[13px] text-foreground';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mb-2.5 block">
      <div className="mb-1 text-xs font-semibold text-muted-foreground">{label}</div>
      {children}
    </label>
  );
}

/** A generic add/edit/remove list editor for the three array-valued widget props this slice
 *  covers (icon-list's items, faq's items, gallery's images). Always commits the *whole* array
 *  back in one onProp call (path is just the array's own prop name, e.g. "items") rather than a
 *  dotted per-field path -- simpler than threading array-index paths through every keystroke, and
 *  setSectionProps/setByPath already treats a path with no dots as a plain whole-value set. */
function ListField<T>({ label, items, render, empty, addLabel, onChange }: {
  label: string; items: T[]; render: (item: T, onEdit: (next: T) => void) => ReactNode; empty: T; addLabel: string; onChange: (next: T[]) => void;
}) {
  return (
    <Field label={label}>
      <div className="grid gap-2">
        {items.map((it, i) => (
          <div key={i} className="flex items-start gap-1.5">
            <div className="grid flex-1 gap-1">{render(it, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}</div>
            <button
              type="button"
              title="Remove"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              className="flex-none rounded-md border border-input bg-background px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-destructive"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" className="mt-1.5" onClick={() => onChange([...items, empty])}>{addLabel}</Button>
    </Field>
  );
}

// Zabely parity (its Inspector.tsx has a real Upload + Library picker on every image field, not
// just a plain URL box): a single reusable image field -- thumbnail preview, direct file upload
// (same product-images bucket/pattern ProductForm.tsx already uses), a Library button reusing the
// existing MediaLibraryModal, and the URL box kept too (pasting an external image link still works).
export function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) {
  const [libOpen, setLibOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('ছবির ফাইল দিন'); return; }
    if (!isImageSizeOk(file)) { if (fileRef.current) fileRef.current.value = ''; return; }
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const name = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('product-images').upload(name, file);
      if (error) { toast.error(error.message || 'আপলোড ব্যর্থ হয়েছে'); return; }
      const { data } = supabase.storage.from('product-images').getPublicUrl(name);
      onChange(data.publicUrl);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Field label={label}>
      <div className="grid gap-1.5">
        {value && (
          <img src={value} alt="" className="h-24 w-auto rounded-md border border-border object-cover" />
        )}
        <input className={input} placeholder="https://... (অথবা Upload/Library ব্যবহার করুন)" value={value} onChange={(e) => onChange(e.target.value)} />
        <div className="flex gap-1.5">
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? 'Uploading…' : 'Upload'}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setLibOpen(true)}>Library</Button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
      </div>
      <MediaLibraryModal open={libOpen} onOpenChange={setLibOpen} defaultBucket="product-images" onSelect={(urls) => urls[0] && onChange(urls[0])} />
    </Field>
  );
}

/** Every widget type's Content-tab fields (the per-type `props` editor this file has always had).
 *  Split out from the default export so that export can add the Content/Style tab switcher around
 *  it without re-indenting this whole switch. */
function ContentFields({ w, onProp }: { w: SectionWidget; onProp: SectionInspectorProps['onProp'] }) {
  const set = (path: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onProp(w.id, path, e.target.value);

  switch (w.type) {
    case 'heading':
      return (
        <>
          <Field label="Text"><textarea className={input} rows={3} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Heading level">
            <select className={input} value={w.props.tag || 'h2'} onChange={set('tag')}>
              <option value="h1">H1</option>
              <option value="h2">H2</option>
              <option value="h3">H3</option>
            </select>
          </Field>
        </>
      );
    case 'text':
      return <Field label="Text"><textarea className={input} rows={5} value={w.props.text || ''} onChange={set('text')} /></Field>;
    case 'image':
      return (
        <>
          <ImageField label="Image" value={w.props.src || ''} onChange={(url) => onProp(w.id, 'src', url)} />
          <Field label="Alt text"><input className={input} value={w.props.alt || ''} onChange={set('alt')} /></Field>
        </>
      );
    case 'video':
      return <Field label="Video URL (YouTube, Facebook or a direct file link)"><input className={input} value={w.props.url || ''} onChange={set('url')} /></Field>;
    case 'button': {
      const action = w.props.action || 'order';
      const hrefLabel = action === 'call' ? 'Phone number' : action === 'whatsapp' ? 'WhatsApp number' : 'URL';
      return (
        <>
          <Field label="Button text"><input className={input} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Action">
            <select className={input} value={action} onChange={set('action')}>
              <option value="order">Scroll to order form</option>
              <option value="call">Call a number</option>
              <option value="whatsapp">Open WhatsApp</option>
              <option value="link">Open a link</option>
            </select>
          </Field>
          {action !== 'order' && <Field label={hrefLabel}><input className={input} value={w.props.href || ''} onChange={set('href')} /></Field>}
        </>
      );
    }
    case 'spacer':
      return (
        <Field label="Height (px)">
          <input
            type="number"
            className={input}
            value={w.props.h ?? 32}
            onChange={(e) => onProp(w.id, 'h', e.target.value === '' ? 32 : Number(e.target.value))}
          />
        </Field>
      );
    case 'badge':
      return <Field label="Badge text"><input className={input} value={w.props.text || ''} onChange={set('text')} /></Field>;
    case 'icon-box':
      return (
        <>
          <Field label="Title"><input className={input} value={w.props.title || ''} onChange={set('title')} /></Field>
          <Field label="Text"><textarea className={input} rows={3} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Layout">
            <select className={input} value={w.props.layout === 'row' ? 'row' : 'column'} onChange={set('layout')}>
              <option value="column">Stacked (icon above text)</option>
              <option value="row">Side by side</option>
            </select>
          </Field>
        </>
      );
    case 'review':
      return (
        <>
          <Field label="Quote"><textarea className={input} rows={4} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Stars (1-5)">
            <input type="number" className={input} min={1} max={5} value={w.props.stars ?? 5} onChange={(e) => onProp(w.id, 'stars', e.target.value === '' ? 5 : Number(e.target.value))} />
          </Field>
          <Field label="Name"><input className={input} value={w.props.name || ''} onChange={set('name')} /></Field>
          <Field label="Place / title"><input className={input} value={w.props.place || ''} onChange={set('place')} /></Field>
          <ImageField label="Photo (optional)" value={w.props.image || ''} onChange={(url) => onProp(w.id, 'image', url)} />
        </>
      );
    case 'icon-list':
      return (
        <ListField
          label="Items"
          items={(w.props.items || []) as { text?: string }[]}
          empty={{ text: '' }}
          addLabel="+ Add item"
          onChange={(next) => onProp(w.id, 'items', next)}
          render={(it, onEdit) => <input className={input} placeholder="Item text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />}
        />
      );
    case 'faq':
      return (
        <ListField
          label="Questions"
          items={(w.props.items || []) as { q?: string; a?: string }[]}
          empty={{ q: '', a: '' }}
          addLabel="+ Add question"
          onChange={(next) => onProp(w.id, 'items', next)}
          render={(it, onEdit) => (
            <>
              <input className={input} placeholder="Question" value={it.q || ''} onChange={(e) => onEdit({ ...it, q: e.target.value })} />
              <textarea className={input} rows={2} placeholder="Answer" value={it.a || ''} onChange={(e) => onEdit({ ...it, a: e.target.value })} />
            </>
          )}
        />
      );
    case 'gallery':
      return (
        <ListField
          label="Images"
          items={(w.props.images || []) as string[]}
          empty=""
          addLabel="+ Add image"
          onChange={(next) => onProp(w.id, 'images', next)}
          render={(src, onEdit) => <ImageField label="" value={src} onChange={onEdit} />}
        />
      );
    case 'countdown': {
      const mode = w.props.mode || 'visitor';
      return (
        <>
          <Field label="Mode">
            <select className={input} value={mode} onChange={set('mode')}>
              <option value="visitor">Per-visitor (resets for each new visitor)</option>
              <option value="daily">Daily (ends at midnight, Bangladesh time)</option>
              <option value="fixed">Fixed date and time</option>
            </select>
          </Field>
          {mode === 'visitor' && <Field label="Hours"><input type="number" className={input} value={w.props.hours ?? 24} onChange={(e) => onProp(w.id, 'hours', e.target.value === '' ? 24 : Number(e.target.value))} /></Field>}
          {mode === 'fixed' && <Field label="Ends at (YYYY-MM-DD HH:MM)"><input className={input} placeholder="2026-01-01 00:00" value={w.props.endAt || ''} onChange={set('endAt')} /></Field>}
          <Field label="Label"><input className={input} value={w.props.label || ''} onChange={set('label')} /></Field>
          <Field label="Suffix (bar variant only)"><input className={input} value={w.props.suffix || ''} onChange={set('suffix')} /></Field>
          <Field label="Style">
            <select className={input} value={w.props.variant || 'boxes'} onChange={set('variant')}>
              <option value="boxes">Boxes (hours / minutes / seconds)</option>
              <option value="bar">Bar</option>
              <option value="inline">Inline</option>
            </select>
          </Field>
        </>
      );
    }
    case 'compare':
      return (
        <>
          <ImageField label="Before image" value={w.props.before || ''} onChange={(url) => onProp(w.id, 'before', url)} />
          <ImageField label="After image" value={w.props.after || ''} onChange={(url) => onProp(w.id, 'after', url)} />
          <Field label={'"Before" label'}><input className={input} value={w.props.labelBefore || ''} onChange={set('labelBefore')} /></Field>
          <Field label={'"After" label'}><input className={input} value={w.props.labelAfter || ''} onChange={set('labelAfter')} /></Field>
        </>
      );
    case 'html':
      return <Field label="Custom HTML"><textarea className={cn(input, 'font-mono')} rows={8} value={w.props.code || ''} onChange={set('code')} /></Field>;
    case 'price':
      return (
        <>
          <p className={cn(muted, 'mt-0')}>The price normally comes from the product(s) attached to this page. These fields override it -- leave them blank to use the real price.</p>
          <Field label="Sale price override">
            <input type="number" className={input} value={w.props.salePrice ?? ''} onChange={(e) => onProp(w.id, 'salePrice', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          <Field label="Original (crossed-out) price override">
            <input type="number" className={input} value={w.props.originalPrice ?? ''} onChange={(e) => onProp(w.id, 'originalPrice', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          <Field label="Savings label"><input className={input} value={w.props.savingsLabel || ''} onChange={set('savingsLabel')} /></Field>
        </>
      );
    case 'checkout':
      return <p className={muted}>The order form is wired to the page automatically -- there's nothing to configure here.</p>;
    case 'divider':
      return (
        <>
          <Field label="Thickness (px)"><input type="number" className={input} value={w.props.thickness ?? 2} onChange={(e) => onProp(w.id, 'thickness', e.target.value === '' ? 2 : Number(e.target.value))} /></Field>
          <Field label="Style">
            <select className={input} value={w.props.line || 'solid'} onChange={set('line')}>
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </Field>
        </>
      );
    case 'stockbar': {
      const variant = w.props.variant || 'bar';
      return (
        <>
          <Field label="Style">
            <select className={input} value={variant} onChange={set('variant')}>
              <option value="bar">Progress bar</option>
              <option value="gauge">Gauge</option>
            </select>
          </Field>
          <Field label="Text / title"><input className={input} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Percent filled (0-100)">
            <input type="number" min={0} max={100} className={input} value={w.props.percent ?? (variant === 'gauge' ? 100 : 70)} onChange={(e) => onProp(w.id, 'percent', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          {variant === 'gauge' && (
            <>
              <Field label="Left label"><input className={input} value={w.props.left || ''} onChange={set('left')} /></Field>
              <Field label="Right label"><input className={input} value={w.props.right || ''} onChange={set('right')} /></Field>
            </>
          )}
        </>
      );
    }
    case 'marquee':
      return (
        <>
          <ListField
            label="Scrolling items"
            items={(w.props.items || []) as { text?: string }[]}
            empty={{ text: '' }}
            addLabel="+ Add item"
            onChange={(next) => onProp(w.id, 'items', next)}
            render={(it, onEdit) => <input className={input} placeholder="Item text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />}
          />
          <Field label="Separator"><input className={input} value={w.props.sep ?? '✦'} onChange={set('sep')} /></Field>
          <Field label="Speed (seconds per loop)"><input type="number" className={input} value={w.props.speed ?? 24} onChange={(e) => onProp(w.id, 'speed', e.target.value === '' ? 24 : Number(e.target.value))} /></Field>
        </>
      );
    case 'table':
      return (
        <ListField
          label="Rows"
          items={(w.props.rows || []) as { a?: string; b?: string }[]}
          empty={{ a: '', b: '' }}
          addLabel="+ Add row"
          onChange={(next) => onProp(w.id, 'rows', next)}
          render={(r, onEdit) => (
            <>
              <input className={input} placeholder="Label" value={r.a || ''} onChange={(e) => onEdit({ ...r, a: e.target.value })} />
              <input className={input} placeholder="Value" value={r.b || ''} onChange={(e) => onEdit({ ...r, b: e.target.value })} />
            </>
          )}
        />
      );
    case 'counter':
      return (
        <ListField
          label="Numbers"
          items={(w.props.items || []) as { value?: number | string; label?: string; prefix?: string; suffix?: string }[]}
          empty={{ value: 0, label: '', prefix: '', suffix: '' }}
          addLabel="+ Add number"
          onChange={(next) => onProp(w.id, 'items', next)}
          render={(it, onEdit) => (
            <>
              <input type="number" className={input} placeholder="Value" value={it.value ?? 0} onChange={(e) => onEdit({ ...it, value: e.target.value === '' ? 0 : Number(e.target.value) })} />
              <input className={input} placeholder="Label" value={it.label || ''} onChange={(e) => onEdit({ ...it, label: e.target.value })} />
            </>
          )}
        />
      );
    case 'steps':
      return (
        <>
          <Field label="Direction">
            <select className={input} value={w.props.dir === 'stack' ? 'stack' : 'row'} onChange={set('dir')}>
              <option value="row">Row (side by side)</option>
              <option value="stack">Stacked (top to bottom)</option>
            </select>
          </Field>
          <ListField
            label="Steps"
            items={(w.props.items || []) as { title?: string; text?: string }[]}
            empty={{ title: '', text: '' }}
            addLabel="+ Add step"
            onChange={(next) => onProp(w.id, 'items', next)}
            render={(it, onEdit) => (
              <>
                <input className={input} placeholder="Title" value={it.title || ''} onChange={(e) => onEdit({ ...it, title: e.target.value })} />
                <textarea className={input} rows={2} placeholder="Text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
              </>
            )}
          />
        </>
      );
    case 'tabs':
      return (
        <ListField
          label="Tabs"
          items={(w.props.items || []) as { label?: string; title?: string; text?: string }[]}
          empty={{ label: '', title: '', text: '' }}
          addLabel="+ Add tab"
          onChange={(next) => onProp(w.id, 'items', next)}
          render={(it, onEdit) => (
            <>
              <input className={input} placeholder="Tab label" value={it.label || ''} onChange={(e) => onEdit({ ...it, label: e.target.value })} />
              <input className={input} placeholder="Heading" value={it.title || ''} onChange={(e) => onEdit({ ...it, title: e.target.value })} />
              <textarea className={input} rows={3} placeholder="Content" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
            </>
          )}
        />
      );
    case 'popup': {
      const trigger = w.props.trigger || 'time';
      return (
        <>
          <Field label="Trigger">
            <select className={input} value={trigger} onChange={set('trigger')}>
              <option value="time">After a delay</option>
              <option value="exit">On exit intent (desktop only)</option>
              <option value="scroll">After scrolling 60% of the page</option>
            </select>
          </Field>
          {trigger === 'time' && (
            <Field label="Delay (seconds)">
              <input type="number" className={input} value={w.props.delay ?? 12} onChange={(e) => onProp(w.id, 'delay', e.target.value === '' ? 12 : Number(e.target.value))} />
            </Field>
          )}
          <Field label="Image URL (optional)"><input className={input} value={w.props.image || ''} onChange={set('image')} /></Field>
          <Field label="Title"><input className={input} value={w.props.title || ''} onChange={set('title')} /></Field>
          <Field label="Text"><textarea className={input} rows={3} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Button text"><input className={input} value={w.props.button || ''} onChange={set('button')} /></Field>
          <label className={checkboxLabel}>
            <input type="checkbox" checked={w.props.once !== false} onChange={(e) => onProp(w.id, 'once', e.target.checked)} />
            Show only once per visitor
          </label>
        </>
      );
    }
    case 'cards':
      return (
        <>
          <Field label="Direction">
            <select className={input} value={w.props.dir === 'stack' ? 'stack' : 'row'} onChange={set('dir')}>
              <option value="row">Row (side by side)</option>
              <option value="stack">Stacked (top to bottom)</option>
            </select>
          </Field>
          <Field label="Style">
            <select className={input} value={w.props.variant || 'plain'} onChange={(e) => onProp(w.id, 'variant', e.target.value === 'plain' ? '' : e.target.value)}>
              <option value="plain">Plain</option>
              <option value="overlay">Image overlay</option>
              <option value="info">Info card</option>
            </select>
          </Field>
          <ListField
            label="Cards"
            items={(w.props.items || []) as { image?: string; title?: string; text?: string }[]}
            empty={{ image: '', title: '', text: '' }}
            addLabel="+ Add card"
            onChange={(next) => onProp(w.id, 'items', next)}
            render={(it, onEdit) => (
              <>
                <input className={input} placeholder="Image URL" value={it.image || ''} onChange={(e) => onEdit({ ...it, image: e.target.value })} />
                <input className={input} placeholder="Title" value={it.title || ''} onChange={(e) => onEdit({ ...it, title: e.target.value })} />
                <textarea className={input} rows={2} placeholder="Text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
              </>
            )}
          />
        </>
      );
    case 'matrix':
      return (
        <>
          <Field label="Corner cell (top-left, optional)"><input className={input} value={w.props.corner || ''} onChange={set('corner')} /></Field>
          <Field label="Column headers (3)">
            <div className="grid gap-1.5">
              {[0, 1, 2].map((i) => (
                <input
                  key={i}
                  className={input}
                  placeholder={`Column ${i + 1}`}
                  value={(w.props.heads || [])[i] || ''}
                  onChange={(e) => { const heads = [...(w.props.heads || ['', '', ''])]; heads[i] = e.target.value; onProp(w.id, 'heads', heads); }}
                />
              ))}
            </div>
          </Field>
          <ListField
            label="Rows"
            items={(w.props.rows || []) as { l?: string; a?: string; b?: string; c?: string }[]}
            empty={{ l: '', a: '', b: '', c: '' }}
            addLabel="+ Add row"
            onChange={(next) => onProp(w.id, 'rows', next)}
            render={(r, onEdit) => (
              <>
                <input className={input} placeholder="Row label" value={r.l || ''} onChange={(e) => onEdit({ ...r, l: e.target.value })} />
                <div className="grid grid-cols-3 gap-1">
                  <input className={input} placeholder="+/-" value={r.a || ''} onChange={(e) => onEdit({ ...r, a: e.target.value })} />
                  <input className={input} placeholder="+/-" value={r.b || ''} onChange={(e) => onEdit({ ...r, b: e.target.value })} />
                  <input className={input} placeholder="+/-" value={r.c || ''} onChange={(e) => onEdit({ ...r, c: e.target.value })} />
                </div>
              </>
            )}
          />
          <p className={muted}>Use + or ✓ for a checkmark, - or ✗ for a cross, or any other short text.</p>
        </>
      );
    case 'slider':
      return (
        <>
          <ListField
            label="Slides"
            items={(w.props.items || []) as { image?: string; caption?: string; link?: string }[]}
            empty={{ image: '', caption: '', link: '' }}
            addLabel="+ Add slide"
            onChange={(next) => onProp(w.id, 'items', next)}
            render={(it, onEdit) => (
              <>
                <input className={input} placeholder="Image URL" value={it.image || ''} onChange={(e) => onEdit({ ...it, image: e.target.value })} />
                <input className={input} placeholder="Caption (optional)" value={it.caption || ''} onChange={(e) => onEdit({ ...it, caption: e.target.value })} />
                <input className={input} placeholder="Link URL (optional)" value={it.link || ''} onChange={(e) => onEdit({ ...it, link: e.target.value })} />
              </>
            )}
          />
          <label className={cn(checkboxLabel, 'mb-2.5')}>
            <input type="checkbox" checked={!!w.props.autoplay} onChange={(e) => onProp(w.id, 'autoplay', e.target.checked)} />
            Autoplay
          </label>
          {w.props.autoplay && (
            <Field label="Interval (seconds)">
              <input type="number" className={input} value={w.props.interval ?? 4} onChange={(e) => onProp(w.id, 'interval', e.target.value === '' ? 4 : Number(e.target.value))} />
            </Field>
          )}
          <label className={cn(checkboxLabel, 'mb-1.5')}>
            <input type="checkbox" checked={w.props.arrows !== false} onChange={(e) => onProp(w.id, 'arrows', e.target.checked)} />
            Show arrows
          </label>
          <label className={checkboxLabel}>
            <input type="checkbox" checked={w.props.dots !== false} onChange={(e) => onProp(w.id, 'dots', e.target.checked)} />
            Show dots
          </label>
        </>
      );
    case 'reviews': {
      const grid = w.props.layout === 'grid';
      return (
        <>
          <Field label="Layout">
            <select className={input} value={grid ? 'grid' : 'carousel'} onChange={(e) => onProp(w.id, 'layout', e.target.value === 'grid' ? 'grid' : 'carousel')}>
              <option value="carousel">Carousel (slide through)</option>
              <option value="grid">Grid (all at once)</option>
            </select>
          </Field>
          <ListField
            label="Reviews"
            items={(w.props.items || []) as { name?: string; place?: string; text?: string; stars?: number }[]}
            empty={{ name: '', place: '', text: '', stars: 5 }}
            addLabel="+ Add review"
            onChange={(next) => onProp(w.id, 'items', next)}
            render={(it, onEdit) => (
              <>
                <input className={input} placeholder="Name" value={it.name || ''} onChange={(e) => onEdit({ ...it, name: e.target.value })} />
                <input className={input} placeholder="Place / title" value={it.place || ''} onChange={(e) => onEdit({ ...it, place: e.target.value })} />
                <textarea className={input} rows={2} placeholder="Review text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
                <input type="number" className={input} min={1} max={5} placeholder="Stars" value={it.stars ?? 5} onChange={(e) => onEdit({ ...it, stars: e.target.value === '' ? 5 : Number(e.target.value) })} />
              </>
            )}
          />
          {!grid && (
            <>
              <label className={cn(checkboxLabel, 'mb-1.5')}>
                <input type="checkbox" checked={w.props.arrows !== false} onChange={(e) => onProp(w.id, 'arrows', e.target.checked)} />
                Show arrows
              </label>
              <label className={checkboxLabel}>
                <input type="checkbox" checked={w.props.dots !== false} onChange={(e) => onProp(w.id, 'dots', e.target.checked)} />
                Show dots
              </label>
            </>
          )}
        </>
      );
    }
    case 'vreviews': {
      const grid = w.props.layout === 'grid';
      return (
        <>
          <Field label="Layout">
            <select className={input} value={grid ? 'grid' : 'carousel'} onChange={(e) => onProp(w.id, 'layout', e.target.value === 'grid' ? 'grid' : 'carousel')}>
              <option value="grid">Grid (all at once)</option>
              <option value="carousel">Carousel (slide through)</option>
            </select>
          </Field>
          <Field label="Video shape">
            <select className={input} value={w.props.shape || '9/16'} onChange={set('shape')}>
              <option value="9/16">Vertical (9:16)</option>
              <option value="1/1">Square (1:1)</option>
              <option value="16/9">Horizontal (16:9)</option>
            </select>
          </Field>
          <ListField
            label="Video reviews"
            items={(w.props.items || []) as { url?: string; name?: string; text?: string }[]}
            empty={{ url: '', name: '', text: '' }}
            addLabel="+ Add video"
            onChange={(next) => onProp(w.id, 'items', next)}
            render={(it, onEdit) => (
              <>
                <input className={input} placeholder="Video URL" value={it.url || ''} onChange={(e) => onEdit({ ...it, url: e.target.value })} />
                <input className={input} placeholder="Name" value={it.name || ''} onChange={(e) => onEdit({ ...it, name: e.target.value })} />
                <input className={input} placeholder="Caption (optional)" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
              </>
            )}
          />
        </>
      );
    }
    case 'pricetiles': {
      const variant = w.props.variant || 'strip';
      return (
        <>
          <Field label="Style">
            <select className={input} value={variant} onChange={set('variant')}>
              <option value="strip">Strip (price line)</option>
              <option value="banner">Banner (strip + title)</option>
              <option value="card">Card</option>
              <option value="panel">Panel</option>
              <option value="offer">Big offer block</option>
            </select>
          </Field>
          <Field label="Regular price label"><input className={input} value={w.props.regLabel || ''} onChange={set('regLabel')} /></Field>
          <Field label="Offer price label"><input className={input} value={w.props.offerLabel || ''} onChange={set('offerLabel')} /></Field>
          {(variant === 'strip' || variant === 'banner') && (
            <>
              <label className={cn(checkboxLabel, 'mb-2.5')}>
                <input type="checkbox" checked={w.props.showDelivery !== false} onChange={(e) => onProp(w.id, 'showDelivery', e.target.checked)} />
                Show delivery line
              </label>
              <Field label="Delivery label"><input className={input} value={w.props.delLabel || ''} onChange={set('delLabel')} /></Field>
              <Field label="Delivery value"><input className={input} placeholder="FREE" value={w.props.delValue || ''} onChange={set('delValue')} /></Field>
            </>
          )}
          {variant === 'banner' && (
            <>
              <Field label="Title (part 1)"><input className={input} value={w.props.title1 || ''} onChange={set('title1')} /></Field>
              <Field label="Title (part 2, bold)"><input className={input} value={w.props.title2 || ''} onChange={set('title2')} /></Field>
              <Field label="Subtitle"><input className={input} value={w.props.sub || ''} onChange={set('sub')} /></Field>
            </>
          )}
          {variant === 'offer' && (
            <>
              <Field label="Title"><input className={input} value={w.props.title || ''} onChange={set('title')} /></Field>
              <Field label="Subtitle"><input className={input} value={w.props.sub || ''} onChange={set('sub')} /></Field>
            </>
          )}
          {(variant === 'card' || variant === 'offer') && (
            <Field label="Button text"><input className={input} value={w.props.btnText || ''} onChange={set('btnText')} /></Field>
          )}
          {variant === 'card' && (
            <Field label="Note (optional)"><input className={input} value={w.props.note || ''} onChange={set('note')} /></Field>
          )}
        </>
      );
    }
    default:
      return <p className={muted}>Settings for "{WIDGET_LABELS[w.type] || w.type}" aren't built yet -- coming in a later slice.</p>;
  }
}

const SHADOW_OPTIONS: { value: NonNullable<SectionStyle['shadow']>; label: string }[] = [
  { value: 0, label: 'None' }, { value: 1, label: 'Small' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Large' },
];

/** Universal Style tab -- color, background, typography, spacing, border and shadow. Works the same
 *  for a widget, a column or a section (all three carry a plain `style: SectionStyle`), not just
 *  widgets. Reads/writes the *effective* style for the given device (base style on desktop, that
 *  device's own override on tablet/mobile -- see effectiveSectionStyle/patchSectionStyleFor), so
 *  switching the canvas's device-preview button while this tab is open edits that device, not
 *  always desktop. */
const IMAGE_SHAPE_OPTIONS: [string, string][] = [
  ['', 'Original / default'], ['1/1', 'Square'], ['4/3', 'Landscape 4:3'], ['3/2', 'Landscape 3:2'], ['16/9', 'Wide 16:9'],
  ['21/9', 'Panorama'], ['3/4', 'Portrait 3:4'], ['4/5', 'Portrait 4:5'], ['9/16', 'Vertical 9:16'],
];
const IMAGE_SHAPE_TYPES = new Set(['image', 'video', 'gallery', 'slider', 'reviews', 'cards', 'compare']);
const ITEMS_PER_ROW_TYPES = new Set(['gallery', 'slider', 'reviews', 'cards', 'vreviews']);

function StyleTab({ node, device, onStyle, showDeco, widgetType }: { node: { id: string; style: SectionStyle }; device: SectionDevice; onStyle: NonNullable<SectionInspectorProps['onStyle']>; showDeco?: boolean; widgetType?: SectionWidget['type'] }) {
  const s = effectiveSectionStyle(node.style || {}, device);
  const patch = (p: Partial<SectionStyle>) => onStyle(node.id, p, device);
  const num = (key: keyof SectionStyle) => (e: React.ChangeEvent<HTMLInputElement>) => patch({ [key]: e.target.value === '' ? undefined : Number(e.target.value) } as Partial<SectionStyle>);
  const str = (key: keyof SectionStyle) => (e: React.ChangeEvent<HTMLInputElement>) => patch({ [key]: e.target.value === '' ? undefined : e.target.value } as Partial<SectionStyle>);

  return (
    <>
      {device !== 'desktop' && (
        <p className={cn(muted, 'mt-0')}>Editing the {device === 'tablet' ? 'tablet' : 'mobile'} override only -- switch the preview back to Desktop (above) to edit the base style every device inherits from.</p>
      )}
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        <Field label="Text color"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.color || '#000000'} onChange={str('color')} /></Field>
        <Field label="Background"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.bg || '#ffffff'} onChange={str('bg')} /></Field>
      </div>
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        <Field label="Font size (px)"><input type="number" className={input} value={s.size ?? ''} onChange={num('size')} /></Field>
        <Field label="Font weight">
          <select className={input} value={s.weight ?? ''} onChange={(e) => patch({ weight: e.target.value === '' ? undefined : Number(e.target.value) })}>
            <option value="">Default</option>
            {[400, 500, 600, 700, 800].map((wt) => <option key={wt} value={wt}>{wt}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Font">
        <select className={input} value={s.font || ''} onChange={(e) => patch({ font: (e.target.value || undefined) as SectionStyle['font'] })}>
          <option value="">Page default</option>
          {SECTION_FONT_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </Field>
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        <Field label="Line height"><input type="number" step={0.05} min={0.8} max={3} className={input} value={s.lineHeight ?? ''} onChange={num('lineHeight')} /></Field>
        <Field label="Letter spacing (px)"><input type="number" step={0.1} className={input} value={s.letterSpacing ?? ''} onChange={num('letterSpacing')} /></Field>
      </div>
      <Field label="Alignment">
        <select className={input} value={s.align || ''} onChange={(e) => patch({ align: (e.target.value || undefined) as SectionStyle['align'] })}>
          <option value="">Default</option>
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
        </select>
      </Field>
      <label className={cn(checkboxLabel, 'mb-2.5')}>
        <input type="checkbox" checked={!!s.italic} onChange={(e) => patch({ italic: e.target.checked || undefined })} />
        Italic
      </label>
      {widgetType && IMAGE_SHAPE_TYPES.has(widgetType) && (
        <Field label={`Image shape on ${device}`}>
          <select className={input} value={s.ratio || ''} onChange={(e) => patch({ ratio: e.target.value || undefined })}>
            {IMAGE_SHAPE_OPTIONS.map(([v, label]) => <option key={v || 'default'} value={v}>{label}</option>)}
          </select>
        </Field>
      )}
      {widgetType && ITEMS_PER_ROW_TYPES.has(widgetType) && (
        <Field label={`Items per row on ${device}`}>
          <select className={input} value={s.cols ?? ''} onChange={(e) => patch({ cols: e.target.value === '' ? undefined : Number(e.target.value) })}>
            <option value="">Default</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
      )}
      {widgetType === 'icon-box' && (
        <Field label={`Icon position on ${device}`}>
          <select className={input} value={s.layout || ''} onChange={(e) => patch({ layout: (e.target.value || undefined) as SectionStyle['layout'] })}>
            <option value="">Default</option>
            <option value="stack">On top</option>
            <option value="row">Beside</option>
          </select>
        </Field>
      )}
      <Field label="Padding (top / right / bottom / left, px)">
        <div className="grid grid-cols-4 gap-1">
          <input type="number" className={input} placeholder="T" value={s.padT ?? ''} onChange={num('padT')} />
          <input type="number" className={input} placeholder="R" value={s.padR ?? ''} onChange={num('padR')} />
          <input type="number" className={input} placeholder="B" value={s.padB ?? ''} onChange={num('padB')} />
          <input type="number" className={input} placeholder="L" value={s.padL ?? ''} onChange={num('padL')} />
        </div>
      </Field>
      <Field label="Margin (top / bottom, px)">
        <div className="grid grid-cols-2 gap-1">
          <input type="number" className={input} placeholder="Top" value={s.marT ?? ''} onChange={num('marT')} />
          <input type="number" className={input} placeholder="Bottom" value={s.marB ?? ''} onChange={num('marB')} />
        </div>
      </Field>
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        <Field label="Corner radius (px)"><input type="number" className={input} value={s.radius ?? ''} onChange={num('radius')} /></Field>
        <Field label="Shadow">
          <select className={input} value={s.shadow ?? ''} onChange={(e) => patch({ shadow: (e.target.value === '' ? undefined : Number(e.target.value)) as SectionStyle['shadow'] })}>
            <option value="">Default</option>
            {SHADOW_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
      </div>
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        <Field label="Border width (px)"><input type="number" className={input} value={s.borderW ?? ''} onChange={num('borderW')} /></Field>
        <Field label="Border color"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.borderColor || '#e5e7eb'} onChange={str('borderColor')} /></Field>
      </div>
      <div className="mb-2.5 grid grid-cols-2 gap-2">
        <Field label="Min height (px)"><input type="number" className={input} value={s.minH ?? ''} onChange={num('minH')} /></Field>
        <Field label="Opacity (%)"><input type="number" min={0} max={100} className={input} value={s.opacity ?? ''} onChange={num('opacity')} /></Field>
      </div>
      <label className={cn(checkboxLabel, 'mb-2.5')}>
        <input type="checkbox" checked={!!s.hide} onChange={(e) => patch({ hide: e.target.checked || undefined })} />
        Hide on {device}
      </label>

      <div className="mb-2.5 border-t pt-2.5">
        <p className="mb-2 text-xs font-medium">Color overrides (for widgets that follow the theme's accent/surface colors)</p>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Accent"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.accent || '#e5e7eb'} onChange={str('accent')} /></Field>
          <Field label="Accent text"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.accentText || '#ffffff'} onChange={str('accentText')} /></Field>
          <Field label="Surface"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.surface || '#ffffff'} onChange={str('surface')} /></Field>
        </div>
      </div>

      <div className="mb-2.5 border-t pt-2.5">
        <p className="mb-2 text-xs font-medium">Background image</p>
        <ImageField label="Image" value={s.bgImage || ''} onChange={(v) => patch({ bgImage: v || undefined })} />
        {s.bgImage && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="Overlay darkness (%)"><input type="number" min={0} max={100} className={input} value={s.overlay ?? ''} onChange={num('overlay')} /></Field>
            <Field label="Blur (px)"><input type="number" min={0} max={40} className={input} value={s.bgBlur ?? ''} onChange={num('bgBlur')} /></Field>
          </div>
        )}
        {s.bgImage && (
          <label className={cn(checkboxLabel, 'mt-2')}>
            <input type="checkbox" checked={!!s.parallax} onChange={(e) => patch({ parallax: e.target.checked || undefined })} />
            Parallax (background stays fixed while the page scrolls)
          </label>
        )}
      </div>

      <div className="mb-2.5 border-t pt-2.5">
        <label className="mb-2 flex items-center justify-between">
          <span className={cn(checkboxLabel, 'font-medium')}>Gradient background</span>
          <input
            type="checkbox"
            checked={!!(s.gradA && s.gradB)}
            onChange={(e) => patch(e.target.checked
              ? { gradA: s.gradA || '#4f46e5', gradB: s.gradB || '#111827', gradAngle: s.gradAngle ?? 135, gradType: s.gradType || 'linear' }
              : { gradA: undefined, gradB: undefined, gradC: undefined, textGrad: undefined })}
          />
        </label>
        {s.gradA && s.gradB && (
          <>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Field label="Color 1"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.gradA} onChange={str('gradA')} /></Field>
              <Field label="Color 2"><input type="color" className="h-9 w-full cursor-pointer rounded-md border border-input p-0" value={s.gradB} onChange={str('gradB')} /></Field>
            </div>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Field label="Type">
                <select className={input} value={s.gradType || 'linear'} onChange={(e) => patch({ gradType: e.target.value as SectionStyle['gradType'] })}>
                  <option value="linear">Linear</option>
                  <option value="radial">Radial</option>
                </select>
              </Field>
              {(s.gradType || 'linear') === 'linear' && (
                <Field label={`Angle (${s.gradAngle ?? 135}°)`}>
                  <input type="range" min={0} max={360} className="w-full" value={s.gradAngle ?? 135} onChange={(e) => patch({ gradAngle: Number(e.target.value) })} />
                </Field>
              )}
            </div>
            <label className={checkboxLabel}>
              <input type="checkbox" checked={!!s.textGrad} onChange={(e) => patch({ textGrad: e.target.checked || undefined })} />
              Use as text color (headings/text)
            </label>
          </>
        )}
      </div>

      <div className="border-t pt-2.5">
        <p className="mb-2 text-xs font-medium">Motion effects</p>
        <Field label="Entrance animation (when it scrolls into view)">
          <select className={input} value={s.anim || ''} onChange={(e) => patch({ anim: (e.target.value || undefined) as SectionStyle['anim'] })}>
            <option value="">None</option>
            <option value="fade">Fade in</option>
            <option value="up">Slide up</option>
            <option value="down">Slide down</option>
            <option value="left">Slide from left</option>
            <option value="right">Slide from right</option>
            <option value="zoom">Zoom in</option>
            <option value="flip">Flip in</option>
            <option value="bounce">Bounce in</option>
            <option value="blur">Blur in</option>
            <option value="rise">Rise and grow</option>
            <option value="rotate">Rotate in</option>
          </select>
        </Field>
        {s.anim && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="Duration (s)"><input type="number" step={0.1} min={0.2} max={5} className={input} value={s.animDur ?? ''} placeholder="0.7" onChange={num('animDur')} /></Field>
            <Field label="Delay (s)"><input type="number" step={0.1} min={0} max={5} className={input} value={s.animDelay ?? ''} placeholder="0" onChange={num('animDelay')} /></Field>
          </div>
        )}
        <div className="mt-2">
          <Field label="Endless effect">
            <select className={input} value={s.loop || ''} onChange={(e) => patch({ loop: (e.target.value || undefined) as SectionStyle['loop'] })}>
              <option value="">None</option>
              <option value="pulse">Pulse (good for buttons)</option>
              <option value="float">Float</option>
              <option value="shake">Attention shake</option>
              <option value="glow">Glow</option>
              <option value="swing">Swing</option>
              <option value="spin">Spin</option>
              <option value="cta">Button attention (pulse, ring and shine)</option>
              <option value="heartbeat">Heartbeat</option>
              <option value="wobble">Wobble</option>
            </select>
          </Field>
        </div>
        <div className="mt-2">
          <Field label="Hover effect (desktop)">
            <select className={input} value={s.hover || ''} onChange={(e) => patch({ hover: (e.target.value || undefined) as SectionStyle['hover'] })}>
              <option value="">None</option>
              <option value="lift">Lift up</option>
              <option value="scale">Grow</option>
              <option value="glow">Glow outline</option>
              <option value="tilt">Tilt</option>
              <option value="shine">Shine sweep</option>
            </select>
          </Field>
        </div>
        <label className={cn(checkboxLabel, 'mt-2')}>
          <input type="checkbox" checked={!!s.stagger} onChange={(e) => patch({ stagger: e.target.checked || undefined })} />
          Items come in one by one (lists, cards, gallery, steps)
        </label>
        {showDeco && (
          <div className="mt-2">
            <Field label="Decorative background">
              <select className={input} value={s.deco || ''} onChange={(e) => patch({ deco: (e.target.value || undefined) as SectionStyle['deco'] })}>
                <option value="">None</option>
                <option value="hero">Hero (soft gradient + dotted texture)</option>
                <option value="dots">Dotted texture</option>
                <option value="load">Bordered band with dotted texture</option>
                <option value="offer">Offer (accent glow + dotted texture)</option>
              </select>
            </Field>
          </div>
        )}
      </div>
    </>
  );
}

/** Preset 12-grid column layouts for a section, ported from Zabely's own Inspector.tsx (LAYOUTS). */
const COLUMN_LAYOUTS: { label: string; spans: number[] }[] = [
  { label: '1', spans: [12] }, { label: '1/2 · 1/2', spans: [6, 6] }, { label: '2/3 · 1/3', spans: [8, 4] }, { label: '1/3 · 2/3', spans: [4, 8] },
  { label: '7 · 5', spans: [7, 5] }, { label: '5 · 7', spans: [5, 7] }, { label: '3 columns', spans: [4, 4, 4] }, { label: '4 columns', spans: [3, 3, 3, 3] },
];

/** A section's own Content-tab fields -- layout, not per-widget props (sections have no `props`):
 *  a column-count-and-width preset grid (via setColumnSpans, re-spreading the section's columns and
 *  keeping their widgets -- see sectionOps.ts), max width, the gap between columns, and whether
 *  columns stack in reverse order on mobile. */
function SectionLayoutFields({ section, onNodeField, onSetSpans }: { section: Section; onNodeField: NonNullable<SectionInspectorProps['onNodeField']>; onSetSpans?: SectionInspectorProps['onSetSpans'] }) {
  const spans = section.columns.map((c) => c.span);
  return (
    <>
      <Field label="Name (for your reference, shown in Layers)">
        <input className={input} value={section.name || ''} onChange={(e) => onNodeField(section.id, { name: e.target.value || undefined })} />
      </Field>
      {onSetSpans && (
        <Field label="Columns">
          <div className="grid grid-cols-2 gap-1.5">
            {COLUMN_LAYOUTS.map((l) => (
              <Button
                key={l.label}
                type="button"
                size="sm"
                variant={JSON.stringify(spans) === JSON.stringify(l.spans) ? 'default' : 'outline'}
                className="h-8 text-xs"
                onClick={() => onSetSpans(section.id, l.spans)}
              >
                {l.label}
              </Button>
            ))}
          </div>
        </Field>
      )}
      <Field label="Max width (px)">
        <input type="number" className={input} value={section.maxW ?? ''} onChange={(e) => onNodeField(section.id, { maxW: e.target.value === '' ? undefined : Number(e.target.value) })} />
      </Field>
      <Field label="Gap between columns (px)">
        <input type="number" className={input} value={section.gap ?? ''} onChange={(e) => onNodeField(section.id, { gap: e.target.value === '' ? undefined : Number(e.target.value) })} />
      </Field>
      {section.columns.length > 1 && (
        <label className={checkboxLabel}>
          <input type="checkbox" checked={!!section.reverseM} onChange={(e) => onNodeField(section.id, { reverseM: e.target.checked || undefined })} />
          Reverse column order on mobile
        </label>
      )}
    </>
  );
}

/** A column's own Content-tab fields -- its width on the currently-previewed device (desktop edits
 *  the column's own `span`; tablet/mobile edit that device's own style override, same split every
 *  other per-device Style edit uses -- see sectionDeviceRules in SectionPageRenderer.tsx, which reads
 *  a column's tablet/mobile `span` from its style override, not its base field), and vertical
 *  alignment of its widgets. */
function ColumnLayoutFields({ column, device, onNodeField, onStyle }: { column: SectionColumn; device: SectionDevice; onNodeField: NonNullable<SectionInspectorProps['onNodeField']>; onStyle?: SectionInspectorProps['onStyle'] }) {
  const effectiveSpan = device === 'desktop' ? column.span : effectiveSectionStyle(column.style || {}, device).span ?? (device === 'mobile' ? 12 : column.span);
  return (
    <>
      <Field label={`Width on ${device} (of 12)`}>
        <input
          type="number"
          min={1}
          max={12}
          className={input}
          value={effectiveSpan ?? ''}
          onChange={(e) => {
            const v = e.target.value === '' ? undefined : Math.max(1, Math.min(12, Number(e.target.value)));
            if (device === 'desktop') onNodeField(column.id, { span: v ?? 12 });
            else onStyle?.(column.id, { span: v }, device);
          }}
        />
      </Field>
      <Field label="Vertical alignment">
        <select className={input} value={column.valign || 'start'} onChange={(e) => onNodeField(column.id, { valign: e.target.value === 'start' ? undefined : e.target.value })}>
          <option value="start">Top</option>
          <option value="center">Middle</option>
          <option value="end">Bottom</option>
        </select>
      </Field>
    </>
  );
}

export default function SectionInspector({ content, selectedId, onProp, onStyle, onNodeField, onSetSpans, device = 'desktop' }: SectionInspectorProps) {
  const [tab, setTab] = useState<'content' | 'style'>('content');
  if (!selectedId) return <p className={muted}>Select something on the canvas to edit its settings.</p>;

  const foundWidget = findSectionWidget(content, selectedId);
  const foundColumn = !foundWidget ? findSectionColumn(content, selectedId) : null;
  const foundSection = !foundWidget && !foundColumn ? content.sections.find((s) => s.id === selectedId) : null;

  let node: { id: string; style: SectionStyle } | null = null;
  let contentFields: ReactNode = null;
  if (foundWidget) {
    node = foundWidget.widget;
    contentFields = <ContentFields w={foundWidget.widget} onProp={onProp} />;
  } else if (foundColumn) {
    node = foundColumn.column;
    contentFields = onNodeField
      ? <ColumnLayoutFields column={foundColumn.column} device={device} onNodeField={onNodeField} onStyle={onStyle} />
      : <p className={muted}>Column settings aren't editable here yet -- coming in a later slice.</p>;
  } else if (foundSection) {
    node = foundSection;
    contentFields = onNodeField
      ? <SectionLayoutFields section={foundSection} onNodeField={onNodeField} onSetSpans={onSetSpans} />
      : <p className={muted}>Section settings aren't editable here yet -- coming in a later slice.</p>;
  }

  if (!node) return <p className={muted}>Section and column settings aren't editable here yet -- coming in a later slice.</p>;

  return (
    <>
      {onStyle && (
        <div className="mb-3 flex gap-1 rounded-md bg-muted p-1 text-xs font-medium">
          <button type="button" className={cn('flex-1 rounded px-2 py-1', tab === 'content' ? 'bg-background shadow-sm' : 'text-muted-foreground')} onClick={() => setTab('content')}>Content</button>
          <button type="button" className={cn('flex-1 rounded px-2 py-1', tab === 'style' ? 'bg-background shadow-sm' : 'text-muted-foreground')} onClick={() => setTab('style')}>Style</button>
        </div>
      )}
      {tab === 'style' && onStyle
        ? <StyleTab node={node} device={device} onStyle={onStyle} showDeco={!!foundSection} widgetType={foundWidget?.widget.type} />
        : contentFields}
    </>
  );
}
