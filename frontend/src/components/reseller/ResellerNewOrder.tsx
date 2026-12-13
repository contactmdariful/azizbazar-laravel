import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useShippingRates } from '@/hooks/useSettings';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import ResellerProductPicker, { OrderProductImage } from './ResellerProductPicker';

type Variant = { id: string; stock: number; sizes: { name: string } | null; colors: { name: string } | null };
type Prod = { id: string; name_en: string; price: number; reseller_price: number; image?: string; variants: Variant[] };
type Line = { key: string; product: Prod; variant_id: string | null; quantity: number };

const variantLabel = (v: Variant) => [v.sizes?.name, v.colors?.name].filter(Boolean).join(' / ') || 'Default';

const ResellerNewOrder = () => {
  const qc = useQueryClient();
  const { data: rates } = useShippingRates();
  const [lines, setLines] = useState<Line[]>([]);
  const [form, setForm] = useState({ name: '', phone: '', address: '', zone: '', sale: '', notes: '' });

  const { data: products = [], isLoading: productsLoading, isError: productsError, refetch: refetchProducts } = useQuery({
    queryKey: ['reseller-order-products'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('product_reseller_prices')
        .select('reseller_price, products(id, name_en, price, is_active, product_images(image_url, sort_order), product_variants(id, stock, sizes(name), colors(name)))');
      if (error) throw error;
      return (data || []).filter((r: any) => r.products?.is_active).map((r: any): Prod => ({
        id: r.products.id, name_en: r.products.name_en, price: Number(r.products.price), reseller_price: Number(r.reseller_price),
        image: [...(r.products.product_images || [])].sort((a: any, b: any) => a.sort_order - b.sort_order)[0]?.image_url,
        variants: r.products.product_variants || [],
      })).sort((a: Prod, b: Prod) => a.name_en.localeCompare(b.name_en));
    },
  });

  const { data: packaging = 0 } = useQuery({
    queryKey: ['reseller-packaging-cost'],
    queryFn: async () => {
      const { data } = await (supabase as any).from('reseller_settings').select('packaging_cost').limit(1).maybeSingle();
      return Number(data?.packaging_cost ?? 0);
    },
  });

  const base = lines.reduce((s, l) => s + l.product.reseller_price * l.quantity, 0);
  const retail = lines.reduce((s, l) => s + l.product.price * l.quantity, 0);
  const shipping = form.zone ? Number((rates as any)?.[form.zone] ?? (form.zone === 'inside_dhaka' ? 60 : 120)) : 0;
  const sale = Number(form.sale) || 0;
  const profit = sale - base - packaging;
  const minSale = base + packaging;

  const addProduct = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const v = p.variants.find((x) => x.stock > 0) || null;
    setLines((ls) => [...ls, { key: crypto.randomUUID(), product: p, variant_id: v?.id ?? null, quantity: 1 }]);
  };
  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submit = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('manage-resellers', {
        body: {
          action: 'create_order', customer_name: form.name, customer_phone: form.phone, customer_address: form.address,
          shipping_zone: form.zone, sale_amount: sale, notes: form.notes,
          items: lines.map((l) => ({ product_id: l.product.id, variant_id: l.variant_id, quantity: l.quantity })),
        },
      });
      if (error) throw new Error((await (error as any).context?.json?.().catch(() => null))?.error || error.message);
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (d) => {
      toast.success(`Order ${d.order_number} submitted`);
      setLines([]); setForm({ name: '', phone: '', address: '', zone: '', sale: '', notes: '' });
      qc.invalidateQueries({ queryKey: ['reseller-orders'] });
      qc.invalidateQueries({ queryKey: ['my-reseller'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSubmit = lines.length > 0 && form.name.trim() && /^01\d{9}$/.test(form.phone) && form.address.trim() && form.zone && sale > 0 && profit >= 0;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <Card>
          <CardHeader><CardTitle className="text-base">Products</CardTitle></CardHeader>
          <CardContent className="space-y-3 px-4 sm:px-6">
            <ResellerProductPicker products={products} isLoading={productsLoading} isError={productsError} onRetry={() => { void refetchProducts(); }} onSelect={addProduct} />
            {lines.length === 0 && <p className="text-sm text-muted-foreground">No products added yet.</p>}
            {lines.map((l) => {
              const v = l.product.variants.find((x) => x.id === l.variant_id);
              const max = v ? v.stock : 999;
              return (
                <div key={l.key} className="min-w-0 space-y-3 border-b py-3">
                  <div className="flex items-start gap-3">
                    <div className="h-16 w-16 shrink-0"><OrderProductImage image={l.product.image} name={l.product.name_en} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-snug">{l.product.name_en}</p>
                      <p className="mt-1 text-sm font-semibold text-primary">৳{l.product.reseller_price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Retail ৳{l.product.price.toLocaleString()}</p>
                    </div>
                    <Button size="icon" variant="ghost" className="h-10 w-10 shrink-0 text-destructive" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.product.name_en}`}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-3">
                  {l.product.variants.length > 0 && (
                    <Select value={l.variant_id ?? ''} onValueChange={(val) => update(l.key, { variant_id: val, quantity: 1 })}>
                      <SelectTrigger aria-label={`Variant for ${l.product.name_en}`} className="h-11 w-full min-w-0 sm:w-auto sm:min-w-40 sm:flex-1 [&>span]:truncate"><SelectValue placeholder="Variant" /></SelectTrigger>
                      <SelectContent>
                        {l.product.variants.map((x) => <SelectItem key={x.id} value={x.id} disabled={x.stock <= 0}>{variantLabel(x)} ({x.stock})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="icon" variant="outline" className="h-11 w-11" disabled={l.quantity <= 1} aria-label={`Decrease quantity of ${l.product.name_en}`} onClick={() => update(l.key, { quantity: Math.max(1, l.quantity - 1) })}><Minus className="h-4 w-4" /></Button>
                    <span className="w-8 text-center text-sm">{l.quantity}</span>
                    <Button size="icon" variant="outline" className="h-11 w-11" aria-label={`Increase quantity of ${l.product.name_en}`} disabled={l.quantity >= max} onClick={() => update(l.key, { quantity: l.quantity + 1 })}><Plus className="h-4 w-4" /></Button>
                  </div>
                  <p className="ml-auto whitespace-nowrap text-sm font-semibold">৳{(l.product.reseller_price * l.quantity).toLocaleString()}</p>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Customer details</CardTitle></CardHeader>
          <CardContent className="grid min-w-0 gap-3 px-4 sm:grid-cols-2 sm:px-6 [&>div]:min-w-0">
            <div><Label>Customer name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} /></div>
            <div><Label>Phone (01XXXXXXXXX)</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 11) })} inputMode="numeric" /></div>
            <div className="sm:col-span-2"><Label>Full address</Label><Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={500} rows={2} /></div>
            <div>
              <Label>Delivery area</Label>
              <Select value={form.zone} onValueChange={(z) => setForm({ ...form, zone: z })}>
                <SelectTrigger><SelectValue placeholder="Select area" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="inside_dhaka">Inside Dhaka — ৳{(rates as any)?.inside_dhaka ?? 60}</SelectItem>
                  <SelectItem value="outside_dhaka">Outside Dhaka — ৳{(rates as any)?.outside_dhaka ?? 120}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>Your selling price (products only)</Label><Input type="number" min={0} value={form.sale} onChange={(e) => setForm({ ...form, sale: e.target.value })} placeholder={retail ? `e.g. ${retail}` : ''} /></div>
            <div className="sm:col-span-2"><Label>Note (optional)</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={1000} rows={2} /></div>
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit lg:sticky lg:top-24">
        <CardHeader><CardTitle className="text-base">Profit calculator</CardTitle></CardHeader>
        <CardContent className="space-y-2 px-4 text-sm sm:px-6">
          <Row label="Your selling price" value={sale} />
          <Row label="Reseller price (products)" value={-base} />
          <Row label="Packaging cost" value={-packaging} />
          <div className="border-t pt-2"><Row label="Your profit" value={profit} strong tone={profit < 0 ? 'text-destructive' : 'text-primary'} /></div>
          {lines.length > 0 && profit < 0 && <p className="text-xs text-destructive">Selling price must be at least ৳{minSale}.</p>}
          <div className="mt-3 rounded-md bg-muted p-3 space-y-1">
            <Row label="Delivery charge" value={shipping} />
            <Row label="Courier collects from customer" value={sale + shipping} strong />
          </div>
          <p className="text-xs text-muted-foreground">Profit is added to your balance after the order is delivered.</p>
          <Button className="w-full" size="lg" disabled={!canSubmit || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Submit order
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

const Row = ({ label, value, strong, tone }: { label: string; value: number; strong?: boolean; tone?: string }) => (
  <div className={`flex justify-between gap-3 ${strong ? 'font-semibold' : ''} ${tone ?? ''}`}>
    <span className="min-w-0">{label}</span><span className="shrink-0">{value < 0 ? '−' : ''}৳{Math.abs(value).toFixed(0)}</span>
  </div>
);

export default ResellerNewOrder;
