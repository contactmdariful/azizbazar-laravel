import { useMemo, useState } from 'react';
import { ImageIcon, Loader2, PackagePlus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { ResellerProduct } from './useResellerProducts';
import { useShopCategories } from './useResellerProducts';
import ProductSearchBox, { ProductThumb } from './ProductSearchBox';
import { buildCategoryFilters, inCategory, searchProducts, sortProducts } from './productSearch';

export interface OrderProductOption {
  id: string;
  name_en: string;
  price: number;
  reseller_price: number;
  image?: string;
}

export const OrderProductImage = ({ image, name }: { image?: string; name: string }) => {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-md bg-muted">
      {image && !failed ? (
        <img src={image} alt={name} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain" />
      ) : <ImageIcon className="h-6 w-6 text-muted-foreground" aria-label="No product image" />}
    </div>
  );
};

interface Props {
  products: ResellerProduct[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onSelect: (id: string) => void;
}

const ResellerProductPicker = ({ products, isLoading, isError, onRetry, onSelect }: Props) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const { data: shopCats } = useShopCategories();
  const cats = useMemo(() => buildCategoryFilters(products, shopCats || []), [products, shopCats]);
  const filtered = useMemo(() => {
    const list = cat ? products.filter((p) => inCategory(p, cat, cats.rootOf)) : products;
    return search.trim() ? searchProducts(list, search) : sortProducts(list, 'recommended');
  }, [products, search, cat, cats]);
  const choose = (p: ResellerProduct) => { if (p.total_stock <= 0) return; onSelect(p.id); setOpen(false); setSearch(''); };

  return (
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) { setSearch(''); setCat(''); } }}>
      <Button variant="outline" size="lg" className="w-full justify-start gap-3 border-dashed text-primary" onClick={() => setOpen(true)}>
        <PackagePlus className="h-5 w-5 shrink-0" />Add products<Plus className="ml-auto h-4 w-4" />
      </Button>
      <DialogContent className="flex h-[85dvh] max-h-[720px] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-lg p-0" aria-describedby={undefined}>
        <DialogHeader className="shrink-0 px-4 pb-3 pt-5 text-left sm:px-6">
          <DialogTitle>Select a product</DialogTitle>
        </DialogHeader>
        <div className="shrink-0 space-y-3 border-b px-4 pb-3 sm:px-6">
          <ProductSearchBox value={search} onChange={setSearch} products={cat ? products.filter((p) => inCategory(p, cat, cats.rootOf)) : products} onPick={choose} suggest={false} />
          {cats.list.length > 0 && (
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Categories">
              {[{ id: '', name: 'All', count: products.length }, ...cats.list].map((c) => (
                <button key={c.id || 'all'} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}
                  className={cn('inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium',
                    cat === c.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-primary/5')}>
                  {c.name} <span className="opacity-70">{c.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" />Loading products…</div>
          ) : isError ? (
            <div className="space-y-3 py-16 text-center"><p className="text-sm text-destructive">Products could not be loaded.</p><Button variant="outline" onClick={onRetry}>Try again</Button></div>
          ) : filtered.length === 0 ? (
            <div className="space-y-3 py-16 text-center"><p className="text-sm text-muted-foreground">{search ? 'No matching products.' : 'No products available.'}</p>{search && <Button variant="outline" onClick={() => setSearch('')}>Clear search</Button>}</div>
          ) : (
            <ul className="divide-y">
              {filtered.map(product => (
                <li key={product.id}>
                  <Button variant="ghost" disabled={product.total_stock <= 0} className="h-auto w-full justify-start gap-3 whitespace-normal rounded-none px-0 py-3 text-left disabled:opacity-60 sm:gap-4" aria-label={`Add ${product.name_en}`} onClick={() => choose(product)}>
                    <ProductThumb src={product.images[0]} name={product.name_en} className="h-16 w-16 sm:h-20 sm:w-20" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="break-words text-sm font-medium leading-snug">{product.name_en}</p>
                      <p className="text-sm font-semibold text-primary">৳{product.reseller_price.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">Your price</span></p>
                      <p className="text-xs font-normal text-muted-foreground">Retail ৳{product.price.toLocaleString()} · {product.total_stock > 0 ? <span className="text-emerald-700">{product.total_stock} in stock</span> : <span className="text-destructive">Out of stock</span>}</p>
                    </div>
                    <Plus className="h-5 w-5 shrink-0 text-primary" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="shrink-0 border-t bg-muted/40 px-4 py-3 text-xs text-muted-foreground sm:px-6" role="status">{!isLoading && !isError && `${filtered.length} ${filtered.length === 1 ? 'product' : 'products'}`}</div>
      </DialogContent>
    </Dialog>
  );
};

export default ResellerProductPicker;