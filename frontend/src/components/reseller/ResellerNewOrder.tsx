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
import { Loader2, Minus, Plus, Trash2, PlusCircle } from 'lucide-react';
import ResellerProductPicker, { OrderProductImage } from './ResellerProductPicker';
import { useResellerProducts, variantLabel } from './useResellerProducts';
import { useResellerCart } from '@/contexts/ResellerCartContext';

import { PageHead } from './rui';

const ResellerNewOrder = () => {
  const qc = useQueryClient();
  const { data: rates } = useShippingRates();
  const cart = useResellerCart();
  const [form, setForm] = useState({ name: '', phone: '', address: '', zone: '', sale: '', notes: '' });

  const { data: products = [], isLoading: productsLoading, isError: productsError, refetch: refetchProducts } = useResellerProducts();

  const { data: packaging = 0 } = useQuery({
    queryKey: ['reseller-packaging-cost'],
    queryFn: async () => {
      const { data } = await (supabase as any).from('reseller_settings').select('packaging_cost').limit(1).maybeSingle();
      return Number(data?.packaging_cost ?? 0);
    },
  });

  const lines = cart.lines;
  const base = lines.reduce((s, l) => s + l.reseller_price * l.quantity, 0);
  // Prefill the reseller's selling-price field from each line's suggested selling price where
  // the admin set one, falling back to retail — it's always a reference, never enforced.
  const suggestedTotal = lines.reduce((s, l) => s + (l.suggested_selling_price ?? l.price) * l.quantity, 0);
  const shipping = form.zone ? Number((rates as any)?.[form.zone] ?? (form.zone === 'inside_dhaka' ? 60 : 120)) : 0;
  const sale = Number(form.sale) || 0;
  const profit = sale - base - packaging;
  const minSale = base + packaging;

  const addProduct = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    cart.addProduct(p);
  };

  const submit = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('manage-resellers', {
        body: {
          action: 'create_order', customer_name: form.name, customer_phone: form.phone, customer_address: form.address,
          shipping_zone: form.zone, sale_amount: sale, notes: form.notes,
          items: lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: l.quantity })),
        },
      });
      if (error) throw new Error((await (error as any).context?.json?.().catch(() => null))?.error || error.message);
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (d) => {
      toast.success(`Order ${d.order_number} submitted`);
      cart.clear(); setForm({ name: '', phone: '', address: '', zone: '', sale: '', notes: '' });
      qc.invalidateQueries({ queryKey: ['reseller-orders'] });
      qc.invalidateQueries({ queryKey: ['my-reseller'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSubmit = lines.length > 0 && form.name.trim() && /^01\d{9}$/.test(form.phone) && form.address.trim() && form.zone && sale > 0 && profit >= 0;

  return (
    <div className="space-y-5">
    <PageHead icon={PlusCircle} tone="green" title="New order" sub="Add products, enter the customer, set your selling price — your profit updates as you type." />
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <Card>
          <CardHeader><CardTitle className="text-base">Products</CardTitle></CardHeader>
          <CardContent className="space-y-3 px-4 sm:px-6">
            <ResellerProductPicker products={products} isLoading={productsLoading} isError={productsError} onRetry={() => { void refetchProducts(); }} onSelect={addProduct} />
            {lines.length === 0 && <p className="text-sm text-muted-foreground">No products added yet. Add some from here, or from the Products tab.</p>}
            {lines.map((l) => {
              const product = products.find((p) => p.id === l.product_id);
              const variants = product?.variants ?? [];
              const v = variants.find((x) => x.id === l.variant_id);
              const max = v ? v.stock : l.max_stock || 999;
              return (
                <div key={l.key} className="min-w-0 space-y-3 border-b py-3">
                  <div className="flex items-start gap-3">
                    <div className="h-16 w-16 shrink-0"><OrderProductImage image={l.image} name={l.name_en} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-snug">{l.name_en}</p>
                      <p className="mt-1 text-sm font-semibold text-primary">৳{l.reseller_price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Retail ৳{l.price.toLocaleString()}</p>
                    </div>
                    <Button size="icon" variant="ghost" className="h-10 w-10 shrink-0 text-destructive" onClick={() => cart.removeLine(l.key)} aria-label={`Remove ${l.name_en}`}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-3">
                  {variants.length > 0 && (
                    <Select value={l.variant_id ?? ''} onValueChange={(val) => {
                      const nv = variants.find((x) => x.id === val);
                      cart.updateLine(l.key, { variant_id: val, variant_label: nv ? variantLabel(nv) : 'Default', max_stock: nv?.stock ?? 999, quantity: 1 });
                    }}>
                      <SelectTrigger aria-label={`Variant for ${l.name_en}`} className="h-11 w-full min-w-0 sm:w-auto sm:min-w-40 sm:flex-1 [&>span]:truncate"><SelectValue placeholder="Variant" /></SelectTrigger>
                      <SelectContent>
                        {variants.map((x) => <SelectItem key={x.id} value={x.id} disabled={x.stock <= 0}>{variantLabel(x)} ({x.stock})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="icon" variant="outline" className="h-11 w-11" disabled={l.quantity <= 1} aria-label={`Decrease quantity of ${l.name_en}`} onClick={() => cart.updateLine(l.key, { quantity: Math.max(1, l.quantity - 1) })}><Minus className="h-4 w-4" /></Button>
                    <span className="w-8 text-center text-sm">{l.quantity}</span>
                    <Button size="icon" variant="outline" className="h-11 w-11" aria-label={`Increase quantity of ${l.name_en}`} disabled={l.quantity >= max} onClick={() => cart.updateLine(l.key, { quantity: l.quantity + 1 })}><Plus className="h-4 w-4" /></Button>
                  </div>
                  <p className="ml-auto whitespace-nowrap text-sm font-semibold">৳{(l.reseller_price * l.quantity).toLocaleString()}</p>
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
            <div><Label>Your selling price (products only)</Label><Input type="number" min={0} value={form.sale} onChange={(e) => setForm({ ...form, sale: e.target.value })} placeholder={suggestedTotal ? `e.g. ${suggestedTotal}` : ''} /></div>
            <div className="sm:col-span-2"><Label>Note (optional)</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={1000} rows={2} /></div>
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit overflow-hidden rounded-3xl border-[#E8EAF0] lg:sticky lg:top-24">
        <div className="bg-[#0B1120] px-5 py-4 text-white"><p className="text-xs font-semibold text-slate-300">Your profit on this order</p><p aria-live="polite" className={`text-3xl font-extrabold ${profit < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{profit < 0 ? '−' : ''}৳{Math.abs(profit).toLocaleString()}</p></div>
        <CardHeader className="pb-2"><CardTitle className="text-base">Profit calculator</CardTitle></CardHeader>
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
          <Button className="h-12 w-full rounded-xl bg-orange-500 text-base font-bold text-[#0B1120] hover:bg-orange-400" size="lg" disabled={!canSubmit || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Submit order
          </Button>
        </CardContent>
      </Card>
    </div>
    </div>
  );
};

const Row = ({ label, value, strong, tone }: { label: string; value: number; strong?: boolean; tone?: string }) => (
  <div className={`flex justify-between gap-3 ${strong ? 'font-semibold' : ''} ${tone ?? ''}`}>
    <span className="min-w-0">{label}</span><span className="shrink-0">{value < 0 ? '−' : ''}৳{Math.abs(value).toFixed(0)}</span>
  </div>
);

export default ResellerNewOrder;
