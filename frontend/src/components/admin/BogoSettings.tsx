import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';

interface Props {
  enabled: boolean; freeProductId: string; endsAt: string;
  onChange: (v: Partial<{ bogo_enabled: boolean; bogo_free_product_id: string; bogo_ends_at: string }>) => void;
}

const BogoSettings = ({ enabled, freeProductId, endsAt, onChange }: Props) => {
  const [open, setOpen] = useState(false);
  const { data: products = [], isLoading, isError } = useQuery({
    queryKey: ['bogo-product-options'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id, name_en, price, sku').eq('is_active', true).order('name_en').limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const selectedProduct = products.find((product) => product.id === freeProductId);
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex items-center gap-2">
        <Checkbox id="bogo_enabled" checked={enabled} onCheckedChange={(c) => onChange({ bogo_enabled: c === true })} />
        <Label htmlFor="bogo_enabled">Buy 1 Get 1 Free</Label>
      </div>
      {enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="bogo-free-product">Free product</Label>
            <Popover open={open} onOpenChange={setOpen} modal>
              <PopoverTrigger asChild>
                <Button id="bogo-free-product" type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Free product" className="w-full min-w-0 justify-between rounded-md font-normal">
                  <span className="truncate">{selectedProduct ? `${selectedProduct.name_en} — ৳${selectedProduct.price}` : 'Choose free product'}</span>
                  <ChevronsUpDown className="shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] p-0">
                <Command>
                  <CommandInput placeholder="Search products by name or SKU..." aria-label="Search free products" />
                  <CommandList className="max-h-[min(300px,var(--radix-popover-content-available-height))] overscroll-contain">
                    <CommandEmpty>{isLoading ? 'Loading products...' : isError ? 'Unable to load products. Please try again.' : 'No products found.'}</CommandEmpty>
                    <CommandGroup>
                      {products.map((product) => (
                        <CommandItem key={product.id} value={product.id} keywords={[product.name_en, product.sku ?? '']} onSelect={() => {
                          onChange({ bogo_free_product_id: product.id });
                          setOpen(false);
                        }} className="items-start gap-2">
                          <Check className={`mt-0.5 h-4 w-4 shrink-0 ${freeProductId === product.id ? 'opacity-100' : 'opacity-0'}`} />
                          <span className="min-w-0 break-words">{product.name_en} — ৳{product.price}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-1">
            <Label>Offer ends (optional)</Label>
            <Input type="date" value={endsAt} onChange={(e) => onChange({ bogo_ends_at: e.target.value })} />
          </div>
        </div>
      )}
    </div>
  );
};

export default BogoSettings;
