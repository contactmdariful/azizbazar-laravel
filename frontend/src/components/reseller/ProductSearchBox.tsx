import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Package, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ResellerProduct } from './useResellerProducts';
import { normText, searchProducts } from './productSearch';

/** Shows the typed text in bold inside a suggestion's name. */
const Highlight = ({ text, query }: { text: string; query: string }) => {
  const q = normText(query);
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="bg-transparent font-bold text-foreground">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
};

export const ProductThumb = ({ src, name, className }: { src?: string; name: string; className?: string }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted', className)}>
      {src && !failed
        ? <img src={src} alt={name} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
        : <Package className="h-1/2 w-1/2 text-muted-foreground" aria-hidden="true" />}
    </div>
  );
};

interface Props {
  value: string;
  onChange: (v: string) => void;
  products: ResellerProduct[];
  /** A suggestion was chosen (click or Enter on a highlighted one). */
  onPick: (p: ResellerProduct) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
  max?: number;
  /** false: a plain search box (the list under it already shows the matches). */
  suggest?: boolean;
}

/**
 * Search box with live suggestions: from the first letter it lists the best matching products
 * with photo, price and stock. Arrow keys move, Enter opens the highlighted one, Esc closes.
 */
const ProductSearchBox = ({ value, onChange, products, onPick, placeholder = 'Search products…', autoFocus, className, inputClassName, max = 6, suggest = true }: Props) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const all = useMemo(() => (value.trim() ? searchProducts(products, value) : []), [products, value]);
  const shown = all.slice(0, max);

  useEffect(() => setActive(-1), [value]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (p: ResellerProduct) => { setOpen(false); onPick(p); };
  const visible = suggest && open && value.trim().length > 0;

  return (
    <div ref={wrap} className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        role={suggest ? 'combobox' : undefined} aria-expanded={suggest ? visible : undefined} aria-controls={suggest ? listId : undefined}
        aria-autocomplete={suggest ? 'list' : undefined} aria-label="Search products"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={value} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" spellCheck={false}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(shown.length - 1, i + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(-1, i - 1)); }
          else if (e.key === 'Enter') { if (visible && active >= 0 && shown[active]) { e.preventDefault(); pick(shown[active]); } else setOpen(false); }
          else if (e.key === 'Escape') { if (visible) { e.stopPropagation(); setOpen(false); } }
        }}
        className={cn('flex h-11 w-full rounded-full border border-input bg-background pl-9 pr-9 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', inputClassName)}
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => { onChange(''); setOpen(false); }}
          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
          <X className="h-4 w-4" />
        </button>
      )}
      {visible && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg">
          {shown.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">No product matches “{value.trim()}”.</p>
          ) : (
            <ul id={listId} role="listbox" aria-label="Product suggestions" className="max-h-[min(60vh,420px)] overflow-y-auto py-1">
              {shown.map((p, i) => (
                <li key={p.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(p)}
                  className={cn('flex cursor-pointer items-center gap-3 px-3 py-2', i === active && 'bg-accent')}>
                  <ProductThumb src={p.images[0]} name={p.name_en} className="h-11 w-11" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-foreground/90"><Highlight text={p.name_en} query={value} /></p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold text-primary">৳{p.reseller_price.toLocaleString()}</span>
                      {' · '}{p.total_stock > 0 ? `${p.total_stock} in stock` : <span className="text-destructive">Out of stock</span>}
                      {p.categories?.[0] && <> · {p.categories[0].name}</>}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {all.length > shown.length && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(false)}
              className="w-full border-t bg-muted/40 px-4 py-2 text-left text-xs font-medium text-primary hover:bg-muted">
              See all {all.length} results
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default ProductSearchBox;
