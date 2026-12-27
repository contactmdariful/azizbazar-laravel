import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ArrowUpDown, FilterX, Download, Copy, Loader2, Package, ChevronLeft, ChevronRight, Eye, ImageDown, ShoppingCart, Zap, Boxes } from 'lucide-react';
import { useResellerProducts, useShopCategories, ResellerProduct } from './useResellerProducts';
import ProductSearchBox, { ProductThumb } from './ProductSearchBox';
import { buildCategoryFilters, inCategory, profitOf, relatedProducts, searchProducts, sortProducts, SORTS, SortKey, UNCATEGORISED } from './productSearch';

type StockFilter = 'all' | 'in' | 'out';
const PAGE = 24;
const SAVED = 'reseller-catalog-filters';
const loadSaved = (): { cat: string; sub: string; sort: SortKey; stock: StockFilter } => {
  try { return { cat: '', sub: '', sort: 'recommended', stock: 'all', ...JSON.parse(sessionStorage.getItem(SAVED) || '{}') }; }
  catch { return { cat: '', sub: '', sort: 'recommended', stock: 'all' }; }
};

const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={active} onClick={onClick}
    className={cn('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors',
      active ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'bg-card text-foreground/80 hover:border-primary/40 hover:bg-primary/5')}>
    {children}
  </button>
);
import { useResellerCart } from '@/contexts/ResellerCartContext';

type CatalogProduct = ResellerProduct;

import { PageHead } from './rui';

const fetchImageBlob = async (url: string): Promise<Blob> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error('download failed');
  return res.blob();
};

const saveBlob = (blob: Blob, filename: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

interface ResellerCatalogProps {
  /** Navigate to the checkout screen (used by Buy Now, and optionally after Add to Cart). */
  onCheckout?: () => void;
}

const ResellerCatalog = ({ onCheckout }: ResellerCatalogProps = {}) => {
  const { toast } = useToast();
  const cart = useResellerCart();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const [imgIndex, setImgIndex] = useState(0);
  const [progress, setProgress] = useState<{ id: string; done: number; total: number } | null>(null);
  const [savingOne, setSavingOne] = useState(false);
  const saved = useMemo(loadSaved, []);
  const [cat, setCat] = useState(saved.cat);
  const [sub, setSub] = useState(saved.sub);
  const [sort, setSort] = useState<SortKey>(saved.sort);
  const [stock, setStock] = useState<StockFilter>(saved.stock);
  const [shown, setShown] = useState(PAGE);

  const { data: products, isLoading } = useResellerProducts();
  const { data: shopCats } = useShopCategories();
  const cats = useMemo(() => buildCategoryFilters(products || [], shopCats || []), [products, shopCats]);
  const catInfo = cats.list.find((c) => c.id === cat);

  useEffect(() => {
    try { sessionStorage.setItem(SAVED, JSON.stringify({ cat, sub, sort, stock })); } catch { /* private mode */ }
  }, [cat, sub, sort, stock]);
  // a saved category that no longer has products falls back to All
  useEffect(() => {
    if (products && cat && cat !== UNCATEGORISED && !catInfo) { setCat(''); setSub(''); }
  }, [products, cat, catInfo]);
  useEffect(() => setShown(PAGE), [search, cat, sub, sort, stock]);

  const addToCart = (p: CatalogProduct) => {
    cart.addProduct(p);
    toast({ title: 'Added to cart', description: `${p.name_en} added to your cart.` });
  };

  const buyNow = (p: CatalogProduct) => {
    cart.addProduct(p);
    onCheckout?.();
  };

  const filtered = useMemo(() => {
    let list = products || [];
    if (cat) list = list.filter((p) => inCategory(p, sub || cat, cats.rootOf));
    if (stock === 'in') list = list.filter((p) => p.total_stock > 0);
    if (stock === 'out') list = list.filter((p) => p.total_stock <= 0);
    // with search text the best matches come first unless the reseller chose another order
    return search.trim() && sort === 'recommended' ? searchProducts(list, search) : sortProducts(search.trim() ? searchProducts(list, search) : list, sort);
  }, [products, search, cat, sub, stock, sort, cats]);
  const related = useMemo(() => (selected && products ? relatedProducts(selected, products, cats.rootOf) : []), [selected, products, cats]);
  const filtersOn = !!(search.trim() || cat || stock !== 'all' || sort !== 'recommended');
  const clearAll = () => { setSearch(''); setCat(''); setSub(''); setStock('all'); setSort('recommended'); };

  const copyDetails = async (p: CatalogProduct) => {
    const text = `${p.name_en}\n\n${p.description_en ? p.description_en.replace(/<[^>]*>/g, '') + '\n\n' : ''}Price: ৳${p.price}`;
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Copied', description: 'Product name and description copied to clipboard.' });
    } catch {
      toast({ title: 'Copy failed', description: 'Your browser blocked clipboard access.', variant: 'destructive' });
    }
  };


  const fileName = (p: CatalogProduct, i: number, blob: Blob) => {
    const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    return `${p.name_en.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${i + 1}.${ext}`;
  };

  const downloadImages = async (p: CatalogProduct) => {
    if (!p.images.length || progress) return;
    const total = p.images.length;
    let ok = 0;
    setProgress({ id: p.id, done: 0, total });
    for (let i = 0; i < total; i++) {
      try {
        const blob = await fetchImageBlob(p.images[i]);
        saveBlob(blob, fileName(p, i, blob));
        ok++;
      } catch {
        // skip failed image
      }
      setProgress({ id: p.id, done: i + 1, total });
      if (i < total - 1) await new Promise((r) => setTimeout(r, 700));
    }
    setProgress(null);
    toast({
      title: ok === total ? 'Images downloaded' : 'Some images failed',
      description: `${ok} of ${total} image(s) saved.`,
      variant: ok ? 'default' : 'destructive',
    });
  };

  const downloadOne = async (p: CatalogProduct, i: number) => {
    setSavingOne(true);
    try {
      const blob = await fetchImageBlob(p.images[i]);
      saveBlob(blob, fileName(p, i, blob));
    } catch {
      toast({ title: 'Download failed', variant: 'destructive' });
    }
    setSavingOne(false);
  };

  const open = (p: CatalogProduct) => { setSelected(p); setImgIndex(0); document.getElementById('rc-dialog-body')?.scrollTo({ top: 0 }); };
  const busy = (p: CatalogProduct) => progress?.id === p.id;
  const allLabel = (p: CatalogProduct, short = false) =>
    busy(p) ? `${progress!.done} / ${progress!.total}` : short ? `All (${p.images.length})` : `Download all (${p.images.length})`;

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!products?.length) {
    return <p className="py-10 text-center text-muted-foreground">No reseller products available yet.</p>;
  }

  return (
    <div className="space-y-4">
      <PageHead icon={Boxes} tone="amber" title="Products" sub="Pick products to sell, copy details and photos for your page, and add them to an order." />
      <div className="relative z-20 -mx-1 md:sticky md:top-16 space-y-3 bg-[#F4F6FB]/95 px-1 pb-2 pt-1 backdrop-blur">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <ProductSearchBox value={search} onChange={setSearch} products={products} onPick={open}
            placeholder="Search by product name, SKU or category…" className="min-w-0 flex-1" />
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select value={stock} onValueChange={(v) => setStock(v as StockFilter)}>
              <SelectTrigger aria-label="Stock" className="h-11 rounded-full sm:w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All stock</SelectItem>
                <SelectItem value="in">In stock</SelectItem>
                <SelectItem value="out">Out of stock</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger aria-label="Sort" className="h-11 rounded-full sm:w-48"><ArrowUpDown className="mr-1 h-4 w-4 shrink-0 text-muted-foreground" /><SelectValue /></SelectTrigger>
              <SelectContent>{SORTS.map((o) => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {(cats.list.length > 0) && (
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]" role="group" aria-label="Categories">
            <Chip active={!cat} onClick={() => { setCat(''); setSub(''); }}>All <span className="opacity-70">{products.length}</span></Chip>
            {cats.list.map((c) => (
              <Chip key={c.id} active={cat === c.id} onClick={() => { setCat(cat === c.id ? '' : c.id); setSub(''); }}>
                {c.name} <span className="opacity-70">{c.count}</span>
              </Chip>
            ))}
            {cats.uncategorised > 0 && (
              <Chip active={cat === UNCATEGORISED} onClick={() => { setCat(cat === UNCATEGORISED ? '' : UNCATEGORISED); setSub(''); }}>
                Other <span className="opacity-70">{cats.uncategorised}</span>
              </Chip>
            )}
          </div>
        )}
        {catInfo && catInfo.children.length > 0 && (
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label={`${catInfo.name} sub-categories`}>
            <Chip active={!sub} onClick={() => setSub('')}>All {catInfo.name}</Chip>
            {catInfo.children.map((c) => (
              <Chip key={c.id} active={sub === c.id} onClick={() => setSub(sub === c.id ? '' : c.id)}>{c.name} <span className="opacity-70">{c.count}</span></Chip>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground" role="status">
          <span>{filtered.length === products.length ? `${products.length} products` : `${filtered.length} of ${products.length} products`}</span>
          {filtersOn && <Button variant="ghost" size="sm" className="h-8" onClick={clearAll}><FilterX className="mr-1 h-4 w-4" />Clear filters</Button>}
        </div>
      </div>

      {!filtered.length ? (
        <div className="space-y-3 py-10 text-center">
          <p className="text-muted-foreground">No products match these filters.</p>
          <Button variant="outline" onClick={clearAll}>Show all products</Button>
        </div>
      ) : (
        <>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {filtered.slice(0, shown).map((p) => (
            <Card key={p.id} className="flex min-w-0 flex-col overflow-hidden">
              <button type="button" className="relative block w-full text-left" onClick={() => open(p)}>
                {p.images[0] ? (
                  <img src={p.images[0]} alt={p.name_en} className={cn('aspect-square w-full object-cover', p.total_stock <= 0 && 'opacity-60 grayscale')} loading="lazy" />
                ) : (
                  <div className="flex aspect-square items-center justify-center bg-muted"><Package className="h-10 w-10 text-muted-foreground" /></div>
                )}
                {p.total_stock <= 0 && <span className="absolute left-2 top-2 rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-destructive-foreground">Out of stock</span>}
                {p.total_stock > 0 && profitOf(p) > 0 && <span className="absolute left-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">Profit ৳{profitOf(p).toLocaleString()}</span>}
              </button>
              <CardContent className="flex flex-1 flex-col gap-2 p-3">
                {p.categories?.[0] && <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{p.categories[0].name}</p>}
                <button type="button" className="line-clamp-2 text-left text-sm font-medium" onClick={() => open(p)}>{p.name_en}</button>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>Reseller ৳{p.reseller_price}</Badge>
                  <span className="text-xs text-muted-foreground line-through">৳{p.price}</span>
                </div>
                {p.suggested_selling_price != null && (
                  <p className="text-xs text-muted-foreground">Suggested sell: ৳{p.suggested_selling_price}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {p.total_stock > 0 ? `${p.total_stock} in stock` : 'Out of stock'}
                </p>
                <div className="mt-auto space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" variant="outline" className="min-w-0 px-2" disabled={p.total_stock <= 0} onClick={() => addToCart(p)}>
                      <ShoppingCart className="mr-1 h-3.5 w-3.5 shrink-0" /><span className="truncate">Add to Cart</span>
                    </Button>
                    <Button size="sm" className="min-w-0 px-2" disabled={p.total_stock <= 0} onClick={() => buyNow(p)}>
                      <Zap className="mr-1 h-3.5 w-3.5 shrink-0" /><span className="truncate">Buy Now</span>
                    </Button>
                  </div>
                  <Button size="sm" variant="ghost" className="w-full" onClick={() => open(p)}>
                    <Eye className="mr-1 h-3.5 w-3.5" />View details
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" variant="outline" className="min-w-0 px-2" onClick={() => copyDetails(p)}>
                      <Copy className="mr-1 h-3.5 w-3.5 shrink-0" /><span className="truncate">Copy</span>
                    </Button>
                    <Button size="sm" variant="outline" className="min-w-0 px-2" disabled={!p.images.length || !!progress} onClick={() => downloadImages(p)}>
                      {busy(p) ? <Loader2 className="mr-1 h-3.5 w-3.5 shrink-0 animate-spin" /> : <Download className="mr-1 h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">{allLabel(p, true)}</span>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        {filtered.length > shown && (
          <div className="flex justify-center pt-2">
            <Button variant="outline" className="rounded-full" onClick={() => setShown((n) => n + PAGE)}>
              Show more ({filtered.length - shown} left)
            </Button>
          </div>
        )}
        </>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="flex max-h-[92dvh] w-[95vw] max-w-3xl flex-col gap-0 overflow-hidden p-0">
          {selected && (
            <>
              <DialogHeader className="border-b px-4 py-3 pr-12 text-left sm:px-6">
                <DialogTitle className="line-clamp-2 text-base sm:text-lg">{selected.name_en}</DialogTitle>
              </DialogHeader>
              <div id="rc-dialog-body" className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="min-w-0">
                    {selected.images.length ? (
                      <>
                        <div className="relative">
                          <img src={selected.images[imgIndex]} alt={selected.name_en} className="aspect-square w-full rounded-lg object-cover" />
                          {selected.images.length > 1 && (
                            <div className="absolute inset-x-2 top-1/2 flex -translate-y-1/2 justify-between">
                              <Button size="icon" variant="secondary" className="h-8 w-8 rounded-full" onClick={() => setImgIndex((i) => (i - 1 + selected.images.length) % selected.images.length)}>
                                <ChevronLeft className="h-4 w-4" />
                              </Button>
                              <Button size="icon" variant="secondary" className="h-8 w-8 rounded-full" onClick={() => setImgIndex((i) => (i + 1) % selected.images.length)}>
                                <ChevronRight className="h-4 w-4" />
                              </Button>
                            </div>
                          )}
                          <span className="absolute bottom-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium">
                            {imgIndex + 1} / {selected.images.length}
                          </span>
                        </div>
                        {selected.images.length > 1 && (
                          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                            {selected.images.map((src, i) => (
                              <button key={src + i} type="button" onClick={() => setImgIndex(i)}
                                className={`h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 ${i === imgIndex ? 'border-primary' : 'border-transparent'}`}>
                                <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
                              </button>
                            ))}
                          </div>
                        )}
                        <Button variant="outline" size="sm" className="mt-2 w-full" disabled={savingOne} onClick={() => downloadOne(selected, imgIndex)}>
                          {savingOne ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ImageDown className="mr-1.5 h-4 w-4" />}
                          Download this image
                        </Button>
                      </>
                    ) : (
                      <div className="flex aspect-square items-center justify-center rounded-lg bg-muted"><Package className="h-10 w-10 text-muted-foreground" /></div>
                    )}
                  </div>
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <Badge className="text-sm">Reseller price: ৳{selected.reseller_price}</Badge>
                      <Badge variant="outline" className="text-sm">Retail: ৳{selected.price}</Badge>
                      {selected.suggested_selling_price != null && (
                        <Badge variant="outline" className="text-sm">Suggested sell: ৳{selected.suggested_selling_price}</Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {selected.total_stock > 0 ? `${selected.total_stock} pcs in stock` : 'Out of stock'}
                    </p>
                    {selected.description_en && (
                      <div className="max-h-64 overflow-y-auto whitespace-pre-line break-words rounded-md border p-3 text-sm text-muted-foreground"
                        dangerouslySetInnerHTML={{ __html: selected.description_en }} />
                    )}
                  </div>
                </div>
                {related.length > 0 && (
                  <section className="mt-5 border-t pt-4" aria-label="Similar products">
                    <h3 className="mb-2 text-sm font-semibold">Similar products you can sell</h3>
                    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
                      {related.map((r) => (
                        <button key={r.id} type="button" onClick={() => open(r)}
                          className="w-32 shrink-0 overflow-hidden rounded-lg border text-left transition hover:border-primary/50 hover:shadow-sm">
                          <ProductThumb src={r.images[0]} name={r.name_en} className="aspect-square w-full rounded-none" />
                          <div className="space-y-0.5 p-2">
                            <p className="line-clamp-2 text-xs font-medium leading-snug">{r.name_en}</p>
                            <p className="text-xs font-semibold text-primary">৳{r.reseller_price.toLocaleString()}</p>
                            {r.total_stock <= 0 && <p className="text-[11px] text-destructive">Out of stock</p>}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
              <div className="space-y-2 border-t bg-background px-4 py-3 sm:px-6">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button variant="outline" disabled={selected.total_stock <= 0} onClick={() => { addToCart(selected); setSelected(null); }}>
                    <ShoppingCart className="mr-1.5 h-4 w-4" />Add to Cart
                  </Button>
                  <Button disabled={selected.total_stock <= 0} onClick={() => { buyNow(selected); setSelected(null); }}>
                    <Zap className="mr-1.5 h-4 w-4" />Buy Now
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button variant="outline" onClick={() => copyDetails(selected)}>
                    <Copy className="mr-1.5 h-4 w-4" />Copy details
                  </Button>
                  <Button variant="outline" disabled={!selected.images.length || !!progress} onClick={() => downloadImages(selected)}>
                    {busy(selected) ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
                    {busy(selected) ? `Downloading ${progress!.done} / ${progress!.total}...` : allLabel(selected)}
                  </Button>
                </div>
                {selected.images.length > 1 && (
                  <p className="text-center text-xs text-muted-foreground">
                    Images save one by one. If your browser asks to "allow multiple downloads", press Allow.
                  </p>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ResellerCatalog;
