import { useQuery } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { bogoSavings, isBogoActive, type BogoProduct } from '@/lib/bogo';

interface Props {
  product: BogoProduct & { price: number; name_en: string };
  compact?: boolean;
}

const BogoOfferBox = ({ product, compact = false }: Props) => {
  const active = isBogoActive(product);
  const { data: free } = useQuery({
    queryKey: ['bogo-free', product.bogo_free_product_id],
    enabled: active,
    queryFn: async () => {
      if (!product.bogo_free_product_id) return null;
      const { data } = await supabase.from('products')
        .select('id, name_en, price, is_active, product_images(image_url, sort_order)')
        .eq('id', product.bogo_free_product_id).maybeSingle();
      return data as any;
    },
  });
  if (!active || !free || free.is_active === false) return null;
  const img = [...(free.product_images ?? [])].sort((a: any, b: any) => a.sort_order - b.sort_order)[0]?.image_url;
  const { combined, pay, saving } = bogoSavings(Number(product.price), Number(free.price));

  if (compact) {
    return (
      <section aria-label="Buy one get one free offer" className="lg:hidden mb-3 overflow-hidden rounded-lg border border-accent/60 bg-accent/5">
        <div className="flex items-center justify-between gap-2 bg-gradient-orange px-3 py-2 text-accent-foreground">
          <p className="bangla-cta flex items-center gap-2 text-sm font-bold">
            <Gift className="h-4 w-4 shrink-0 motion-safe:animate-pulse" aria-hidden />
            ১টি কিনলে ১টি ফ্রি
          </p>
          <span className="bangla-cta shrink-0 text-xs font-semibold">সাশ্রয় ৳{saving}</span>
        </div>
        <div className="flex items-center gap-3 px-3 py-2.5">
          {img && <img src={img} alt={free.name_en} className="h-12 w-12 shrink-0 rounded object-contain bg-background" />}
          <div className="min-w-0 flex-1">
            <p className="bangla-cta text-xs text-primary">সাথে ফ্রি পাবেন</p>
            <p className="line-clamp-2 text-xs font-semibold leading-4">{free.name_en}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs text-muted-foreground line-through">৳{combined}</p>
            <p className="text-lg font-extrabold text-primary">৳{pay}</p>
            <p className="bangla-cta text-[10px] text-muted-foreground">দুটো একসাথে</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="bogo-box rounded-xl border-2 border-accent/60 bg-gradient-to-br from-accent/10 to-primary/10 p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <span className="offer-badge offer-badge--sale text-xs sm:text-sm px-3 py-1.5">
          <Gift className="h-4 w-4 offer-badge__zap" aria-hidden /> ১টি কিনলে ১টি ফ্রি
        </span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        {img && <img src={img} alt={free.name_en} className="h-14 w-14 sm:h-16 sm:w-16 rounded-lg object-cover border border-border bg-background" loading="lazy" />}
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">সাথে ফ্রি পাবেন</p>
          <p className="font-semibold text-sm sm:text-base truncate">{free.name_en}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-background/80 p-2">
          <p className="text-[11px] text-muted-foreground">দুটোর মোট দাম</p>
          <p className="font-semibold line-through text-muted-foreground">৳{combined}</p>
        </div>
        <div className="rounded-lg bg-background/80 p-2">
          <p className="text-[11px] text-muted-foreground">আপনি দিচ্ছেন</p>
          <p className="font-bold text-primary text-lg">৳{pay}</p>
        </div>
        <div className="rounded-lg bg-background/80 p-2">
          <p className="text-[11px] text-muted-foreground">সাশ্রয়</p>
          <p className="font-bold text-accent text-lg">৳{saving}</p>
        </div>
      </div>
    </div>
  );
};

export default BogoOfferBox;
