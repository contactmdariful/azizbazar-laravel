// A per-widget settings panel, the first slice of what Zabely calls its Inspector.tsx (354 lines
// there, covering all 31 widget types' props plus a Style tab and a page-level Theme tab). This
// slice covers only the widget types a page author is most likely to touch by hand rather than
// through the renderer's own inline-editable text (heading/text already have that -- this adds the
// props inline editing can't reach: heading level, image src/alt, video URL, and a button's action
// + destination). Every other widget type gets a plain "not built yet" message instead of silently
// showing nothing, so it's clear this is a gap to fill later, not a bug.
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { isImageSizeOk } from '@/lib/file-size';
import MediaLibraryModal from '../admin/MediaLibraryModal';
import type { SectionPageContent } from './sectionModel';
import { findSectionWidget, WIDGET_LABELS } from './sectionModel';

export interface SectionInspectorProps {
  content: SectionPageContent;
  selectedId: string | null;
  /** Commits a single prop of the given widget -- a thin wrapper over setSectionProps, so `value`
   *  can be a number (a spacer's height) as well as the strings every other field here uses. */
  onProp: (widgetId: string, path: string, value: unknown) => void;
}

const muted: CSSProperties = { fontSize: 12, color: '#6b7280' };
const input: CSSProperties = { width: '100%', padding: '6px 8px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 13, fontFamily: 'inherit' };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'block', marginBottom: 10 }}>
      <div style={{ marginBottom: 4, fontSize: 12, color: '#6b7280', fontWeight: 600 }}>{label}</div>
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
      <div style={{ display: 'grid', gap: 8 }}>
        {items.map((it, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <div style={{ flex: 1, display: 'grid', gap: 4 }}>{render(it, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}</div>
            <button type="button" title="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))} style={{ flex: 'none' }}>✕</button>
          </div>
        ))}
      </div>
      <button type="button" style={{ marginTop: 6 }} onClick={() => onChange([...items, empty])}>{addLabel}</button>
    </Field>
  );
}

// Zabely parity (its Inspector.tsx has a real Upload + Library picker on every image field, not
// just a plain URL box): a single reusable image field -- thumbnail preview, direct file upload
// (same product-images bucket/pattern ProductForm.tsx already uses), a Library button reusing the
// existing MediaLibraryModal, and the URL box kept too (pasting an external image link still works).
function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) {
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
      <div style={{ display: 'grid', gap: 6 }}>
        {value && (
          <img src={value} alt="" style={{ maxHeight: 96, width: 'auto', borderRadius: 6, border: '1px solid #e5e7eb', objectFit: 'cover' }} />
        )}
        <input style={input} placeholder="https://... (অথবা Upload/Library ব্যবহার করুন)" value={value} onChange={(e) => onChange(e.target.value)} />
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" style={{ ...input, cursor: 'pointer', width: 'auto' }} disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
          <button type="button" style={{ ...input, cursor: 'pointer', width: 'auto' }} onClick={() => setLibOpen(true)}>Library</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} style={{ display: 'none' }} />
      </div>
      <MediaLibraryModal open={libOpen} onOpenChange={setLibOpen} defaultBucket="product-images" onSelect={(urls) => urls[0] && onChange(urls[0])} />
    </Field>
  );
}

export default function SectionInspector({ content, selectedId, onProp }: SectionInspectorProps) {
  if (!selectedId) return <p style={muted}>Select something on the canvas to edit its settings.</p>;
  const found = findSectionWidget(content, selectedId);
  if (!found) return <p style={muted}>Section and column settings aren't editable here yet -- coming in a later slice.</p>;
  const w = found.widget;
  const set = (path: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onProp(w.id, path, e.target.value);

  switch (w.type) {
    case 'heading':
      return (
        <>
          <Field label="Text"><textarea style={input} rows={3} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Heading level">
            <select style={input} value={w.props.tag || 'h2'} onChange={set('tag')}>
              <option value="h1">H1</option>
              <option value="h2">H2</option>
              <option value="h3">H3</option>
            </select>
          </Field>
        </>
      );
    case 'text':
      return <Field label="Text"><textarea style={input} rows={5} value={w.props.text || ''} onChange={set('text')} /></Field>;
    case 'image':
      return (
        <>
          <ImageField label="Image" value={w.props.src || ''} onChange={(url) => onProp(w.id, 'src', url)} />
          <Field label="Alt text"><input style={input} value={w.props.alt || ''} onChange={set('alt')} /></Field>
        </>
      );
    case 'video':
      return <Field label="Video URL (YouTube, Facebook or a direct file link)"><input style={input} value={w.props.url || ''} onChange={set('url')} /></Field>;
    case 'button': {
      const action = w.props.action || 'order';
      const hrefLabel = action === 'call' ? 'Phone number' : action === 'whatsapp' ? 'WhatsApp number' : 'URL';
      return (
        <>
          <Field label="Button text"><input style={input} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Action">
            <select style={input} value={action} onChange={set('action')}>
              <option value="order">Scroll to order form</option>
              <option value="call">Call a number</option>
              <option value="whatsapp">Open WhatsApp</option>
              <option value="link">Open a link</option>
            </select>
          </Field>
          {action !== 'order' && <Field label={hrefLabel}><input style={input} value={w.props.href || ''} onChange={set('href')} /></Field>}
        </>
      );
    }
    case 'spacer':
      return (
        <Field label="Height (px)">
          <input
            type="number"
            style={input}
            value={w.props.h ?? 32}
            onChange={(e) => onProp(w.id, 'h', e.target.value === '' ? 32 : Number(e.target.value))}
          />
        </Field>
      );
    case 'badge':
      return <Field label="Badge text"><input style={input} value={w.props.text || ''} onChange={set('text')} /></Field>;
    case 'icon-box':
      return (
        <>
          <Field label="Title"><input style={input} value={w.props.title || ''} onChange={set('title')} /></Field>
          <Field label="Text"><textarea style={input} rows={3} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Layout">
            <select style={input} value={w.props.layout === 'row' ? 'row' : 'column'} onChange={set('layout')}>
              <option value="column">Stacked (icon above text)</option>
              <option value="row">Side by side</option>
            </select>
          </Field>
        </>
      );
    case 'review':
      return (
        <>
          <Field label="Quote"><textarea style={input} rows={4} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Stars (1-5)">
            <input type="number" style={input} min={1} max={5} value={w.props.stars ?? 5} onChange={(e) => onProp(w.id, 'stars', e.target.value === '' ? 5 : Number(e.target.value))} />
          </Field>
          <Field label="Name"><input style={input} value={w.props.name || ''} onChange={set('name')} /></Field>
          <Field label="Place / title"><input style={input} value={w.props.place || ''} onChange={set('place')} /></Field>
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
          render={(it, onEdit) => <input style={input} placeholder="Item text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />}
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
              <input style={input} placeholder="Question" value={it.q || ''} onChange={(e) => onEdit({ ...it, q: e.target.value })} />
              <textarea style={input} rows={2} placeholder="Answer" value={it.a || ''} onChange={(e) => onEdit({ ...it, a: e.target.value })} />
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
            <select style={input} value={mode} onChange={set('mode')}>
              <option value="visitor">Per-visitor (resets for each new visitor)</option>
              <option value="daily">Daily (ends at midnight, Bangladesh time)</option>
              <option value="fixed">Fixed date and time</option>
            </select>
          </Field>
          {mode === 'visitor' && <Field label="Hours"><input type="number" style={input} value={w.props.hours ?? 24} onChange={(e) => onProp(w.id, 'hours', e.target.value === '' ? 24 : Number(e.target.value))} /></Field>}
          {mode === 'fixed' && <Field label="Ends at (YYYY-MM-DD HH:MM)"><input style={input} placeholder="2026-01-01 00:00" value={w.props.endAt || ''} onChange={set('endAt')} /></Field>}
          <Field label="Label"><input style={input} value={w.props.label || ''} onChange={set('label')} /></Field>
          <Field label="Suffix (bar variant only)"><input style={input} value={w.props.suffix || ''} onChange={set('suffix')} /></Field>
          <Field label="Style">
            <select style={input} value={w.props.variant || 'boxes'} onChange={set('variant')}>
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
          <Field label={'"Before" label'}><input style={input} value={w.props.labelBefore || ''} onChange={set('labelBefore')} /></Field>
          <Field label={'"After" label'}><input style={input} value={w.props.labelAfter || ''} onChange={set('labelAfter')} /></Field>
        </>
      );
    case 'html':
      return <Field label="Custom HTML"><textarea style={{ ...input, fontFamily: 'monospace' }} rows={8} value={w.props.code || ''} onChange={set('code')} /></Field>;
    case 'price':
      return (
        <>
          <p style={{ ...muted, marginTop: 0 }}>The price normally comes from the product(s) attached to this page. These fields override it -- leave them blank to use the real price.</p>
          <Field label="Sale price override">
            <input type="number" style={input} value={w.props.salePrice ?? ''} onChange={(e) => onProp(w.id, 'salePrice', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          <Field label="Original (crossed-out) price override">
            <input type="number" style={input} value={w.props.originalPrice ?? ''} onChange={(e) => onProp(w.id, 'originalPrice', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          <Field label="Savings label"><input style={input} value={w.props.savingsLabel || ''} onChange={set('savingsLabel')} /></Field>
        </>
      );
    case 'checkout':
      return <p style={muted}>The order form is wired to the page automatically -- there's nothing to configure here.</p>;
    case 'divider':
      return (
        <>
          <Field label="Thickness (px)"><input type="number" style={input} value={w.props.thickness ?? 2} onChange={(e) => onProp(w.id, 'thickness', e.target.value === '' ? 2 : Number(e.target.value))} /></Field>
          <Field label="Style">
            <select style={input} value={w.props.line || 'solid'} onChange={set('line')}>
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
            <select style={input} value={variant} onChange={set('variant')}>
              <option value="bar">Progress bar</option>
              <option value="gauge">Gauge</option>
            </select>
          </Field>
          <Field label="Text / title"><input style={input} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Percent filled (0-100)">
            <input type="number" min={0} max={100} style={input} value={w.props.percent ?? (variant === 'gauge' ? 100 : 70)} onChange={(e) => onProp(w.id, 'percent', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
          {variant === 'gauge' && (
            <>
              <Field label="Left label"><input style={input} value={w.props.left || ''} onChange={set('left')} /></Field>
              <Field label="Right label"><input style={input} value={w.props.right || ''} onChange={set('right')} /></Field>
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
            render={(it, onEdit) => <input style={input} placeholder="Item text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />}
          />
          <Field label="Separator"><input style={input} value={w.props.sep ?? '✦'} onChange={set('sep')} /></Field>
          <Field label="Speed (seconds per loop)"><input type="number" style={input} value={w.props.speed ?? 24} onChange={(e) => onProp(w.id, 'speed', e.target.value === '' ? 24 : Number(e.target.value))} /></Field>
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
              <input style={input} placeholder="Label" value={r.a || ''} onChange={(e) => onEdit({ ...r, a: e.target.value })} />
              <input style={input} placeholder="Value" value={r.b || ''} onChange={(e) => onEdit({ ...r, b: e.target.value })} />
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
              <input type="number" style={input} placeholder="Value" value={it.value ?? 0} onChange={(e) => onEdit({ ...it, value: e.target.value === '' ? 0 : Number(e.target.value) })} />
              <input style={input} placeholder="Label" value={it.label || ''} onChange={(e) => onEdit({ ...it, label: e.target.value })} />
            </>
          )}
        />
      );
    case 'steps':
      return (
        <>
          <Field label="Direction">
            <select style={input} value={w.props.dir === 'stack' ? 'stack' : 'row'} onChange={set('dir')}>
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
                <input style={input} placeholder="Title" value={it.title || ''} onChange={(e) => onEdit({ ...it, title: e.target.value })} />
                <textarea style={input} rows={2} placeholder="Text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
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
              <input style={input} placeholder="Tab label" value={it.label || ''} onChange={(e) => onEdit({ ...it, label: e.target.value })} />
              <input style={input} placeholder="Heading" value={it.title || ''} onChange={(e) => onEdit({ ...it, title: e.target.value })} />
              <textarea style={input} rows={3} placeholder="Content" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
            </>
          )}
        />
      );
    case 'popup': {
      const trigger = w.props.trigger || 'time';
      return (
        <>
          <Field label="Trigger">
            <select style={input} value={trigger} onChange={set('trigger')}>
              <option value="time">After a delay</option>
              <option value="exit">On exit intent (desktop only)</option>
              <option value="scroll">After scrolling 60% of the page</option>
            </select>
          </Field>
          {trigger === 'time' && (
            <Field label="Delay (seconds)">
              <input type="number" style={input} value={w.props.delay ?? 12} onChange={(e) => onProp(w.id, 'delay', e.target.value === '' ? 12 : Number(e.target.value))} />
            </Field>
          )}
          <Field label="Image URL (optional)"><input style={input} value={w.props.image || ''} onChange={set('image')} /></Field>
          <Field label="Title"><input style={input} value={w.props.title || ''} onChange={set('title')} /></Field>
          <Field label="Text"><textarea style={input} rows={3} value={w.props.text || ''} onChange={set('text')} /></Field>
          <Field label="Button text"><input style={input} value={w.props.button || ''} onChange={set('button')} /></Field>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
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
            <select style={input} value={w.props.dir === 'stack' ? 'stack' : 'row'} onChange={set('dir')}>
              <option value="row">Row (side by side)</option>
              <option value="stack">Stacked (top to bottom)</option>
            </select>
          </Field>
          <Field label="Style">
            <select style={input} value={w.props.variant || 'plain'} onChange={(e) => onProp(w.id, 'variant', e.target.value === 'plain' ? '' : e.target.value)}>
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
                <input style={input} placeholder="Image URL" value={it.image || ''} onChange={(e) => onEdit({ ...it, image: e.target.value })} />
                <input style={input} placeholder="Title" value={it.title || ''} onChange={(e) => onEdit({ ...it, title: e.target.value })} />
                <textarea style={input} rows={2} placeholder="Text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
              </>
            )}
          />
        </>
      );
    case 'matrix':
      return (
        <>
          <Field label="Corner cell (top-left, optional)"><input style={input} value={w.props.corner || ''} onChange={set('corner')} /></Field>
          <Field label="Column headers (3)">
            <div style={{ display: 'grid', gap: 6 }}>
              {[0, 1, 2].map((i) => (
                <input
                  key={i}
                  style={input}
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
                <input style={input} placeholder="Row label" value={r.l || ''} onChange={(e) => onEdit({ ...r, l: e.target.value })} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                  <input style={input} placeholder="+/-" value={r.a || ''} onChange={(e) => onEdit({ ...r, a: e.target.value })} />
                  <input style={input} placeholder="+/-" value={r.b || ''} onChange={(e) => onEdit({ ...r, b: e.target.value })} />
                  <input style={input} placeholder="+/-" value={r.c || ''} onChange={(e) => onEdit({ ...r, c: e.target.value })} />
                </div>
              </>
            )}
          />
          <p style={muted}>Use + or ✓ for a checkmark, - or ✗ for a cross, or any other short text.</p>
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
                <input style={input} placeholder="Image URL" value={it.image || ''} onChange={(e) => onEdit({ ...it, image: e.target.value })} />
                <input style={input} placeholder="Caption (optional)" value={it.caption || ''} onChange={(e) => onEdit({ ...it, caption: e.target.value })} />
                <input style={input} placeholder="Link URL (optional)" value={it.link || ''} onChange={(e) => onEdit({ ...it, link: e.target.value })} />
              </>
            )}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 10 }}>
            <input type="checkbox" checked={!!w.props.autoplay} onChange={(e) => onProp(w.id, 'autoplay', e.target.checked)} />
            Autoplay
          </label>
          {w.props.autoplay && (
            <Field label="Interval (seconds)">
              <input type="number" style={input} value={w.props.interval ?? 4} onChange={(e) => onProp(w.id, 'interval', e.target.value === '' ? 4 : Number(e.target.value))} />
            </Field>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 6 }}>
            <input type="checkbox" checked={w.props.arrows !== false} onChange={(e) => onProp(w.id, 'arrows', e.target.checked)} />
            Show arrows
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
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
            <select style={input} value={grid ? 'grid' : 'carousel'} onChange={(e) => onProp(w.id, 'layout', e.target.value === 'grid' ? 'grid' : 'carousel')}>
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
                <input style={input} placeholder="Name" value={it.name || ''} onChange={(e) => onEdit({ ...it, name: e.target.value })} />
                <input style={input} placeholder="Place / title" value={it.place || ''} onChange={(e) => onEdit({ ...it, place: e.target.value })} />
                <textarea style={input} rows={2} placeholder="Review text" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
                <input type="number" style={input} min={1} max={5} placeholder="Stars" value={it.stars ?? 5} onChange={(e) => onEdit({ ...it, stars: e.target.value === '' ? 5 : Number(e.target.value) })} />
              </>
            )}
          />
          {!grid && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 6 }}>
                <input type="checkbox" checked={w.props.arrows !== false} onChange={(e) => onProp(w.id, 'arrows', e.target.checked)} />
                Show arrows
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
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
            <select style={input} value={grid ? 'grid' : 'carousel'} onChange={(e) => onProp(w.id, 'layout', e.target.value === 'grid' ? 'grid' : 'carousel')}>
              <option value="grid">Grid (all at once)</option>
              <option value="carousel">Carousel (slide through)</option>
            </select>
          </Field>
          <Field label="Video shape">
            <select style={input} value={w.props.shape || '9/16'} onChange={set('shape')}>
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
                <input style={input} placeholder="Video URL" value={it.url || ''} onChange={(e) => onEdit({ ...it, url: e.target.value })} />
                <input style={input} placeholder="Name" value={it.name || ''} onChange={(e) => onEdit({ ...it, name: e.target.value })} />
                <input style={input} placeholder="Caption (optional)" value={it.text || ''} onChange={(e) => onEdit({ ...it, text: e.target.value })} />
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
            <select style={input} value={variant} onChange={set('variant')}>
              <option value="strip">Strip (price line)</option>
              <option value="banner">Banner (strip + title)</option>
              <option value="card">Card</option>
              <option value="panel">Panel</option>
              <option value="offer">Big offer block</option>
            </select>
          </Field>
          <Field label="Regular price label"><input style={input} value={w.props.regLabel || ''} onChange={set('regLabel')} /></Field>
          <Field label="Offer price label"><input style={input} value={w.props.offerLabel || ''} onChange={set('offerLabel')} /></Field>
          {(variant === 'strip' || variant === 'banner') && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 10 }}>
                <input type="checkbox" checked={w.props.showDelivery !== false} onChange={(e) => onProp(w.id, 'showDelivery', e.target.checked)} />
                Show delivery line
              </label>
              <Field label="Delivery label"><input style={input} value={w.props.delLabel || ''} onChange={set('delLabel')} /></Field>
              <Field label="Delivery value"><input style={input} placeholder="FREE" value={w.props.delValue || ''} onChange={set('delValue')} /></Field>
            </>
          )}
          {variant === 'banner' && (
            <>
              <Field label="Title (part 1)"><input style={input} value={w.props.title1 || ''} onChange={set('title1')} /></Field>
              <Field label="Title (part 2, bold)"><input style={input} value={w.props.title2 || ''} onChange={set('title2')} /></Field>
              <Field label="Subtitle"><input style={input} value={w.props.sub || ''} onChange={set('sub')} /></Field>
            </>
          )}
          {variant === 'offer' && (
            <>
              <Field label="Title"><input style={input} value={w.props.title || ''} onChange={set('title')} /></Field>
              <Field label="Subtitle"><input style={input} value={w.props.sub || ''} onChange={set('sub')} /></Field>
            </>
          )}
          {(variant === 'card' || variant === 'offer') && (
            <Field label="Button text"><input style={input} value={w.props.btnText || ''} onChange={set('btnText')} /></Field>
          )}
          {variant === 'card' && (
            <Field label="Note (optional)"><input style={input} value={w.props.note || ''} onChange={set('note')} /></Field>
          )}
        </>
      );
    }
    default:
      return <p style={muted}>Settings for "{WIDGET_LABELS[w.type] || w.type}" aren't built yet -- coming in a later slice.</p>;
  }
}
