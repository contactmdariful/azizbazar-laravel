import { useMemo, useState } from 'react';
import { ImageIcon, Loader2, PackagePlus, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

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
  products: OrderProductOption[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onSelect: (id: string) => void;
}

const ResellerProductPicker = ({ products, isLoading, isError, onRetry, onSelect }: Props) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return products.filter(product => words.every(word => product.name_en.toLowerCase().includes(word)));
  }, [products, search]);

  return (
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) setSearch(''); }}>
      <Button variant="outline" size="lg" className="w-full justify-start gap-3 border-dashed text-primary" onClick={() => setOpen(true)}>
        <PackagePlus className="h-5 w-5 shrink-0" />Add products<Plus className="ml-auto h-4 w-4" />
      </Button>
      <DialogContent className="flex h-[85dvh] max-h-[720px] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-lg p-0" aria-describedby={undefined}>
        <DialogHeader className="shrink-0 px-4 pb-3 pt-5 text-left sm:px-6">
          <DialogTitle>Select a product</DialogTitle>
        </DialogHeader>
        <div className="shrink-0 border-b px-4 pb-4 sm:px-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input aria-label="Search products" placeholder="Search products…" value={search} onChange={event => setSearch(event.target.value)} className="h-11 pl-9" />
          </div>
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
                  <Button variant="ghost" className="h-auto w-full justify-start gap-3 whitespace-normal rounded-none px-0 py-3 text-left sm:gap-4" aria-label={`Add ${product.name_en}`} onClick={() => { onSelect(product.id); setOpen(false); setSearch(''); }}>
                    <div className="h-16 w-16 shrink-0 sm:h-20 sm:w-20"><OrderProductImage image={product.image} name={product.name_en} /></div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="break-words text-sm font-medium leading-snug">{product.name_en}</p>
                      <p className="text-sm font-semibold text-primary">৳{product.reseller_price.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">Your price</span></p>
                      <p className="text-xs font-normal text-muted-foreground">Retail ৳{product.price.toLocaleString()}</p>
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