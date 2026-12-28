import { useState } from 'react';
import { ChevronDown, Loader2, TicketPercent, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { useCoupon } from '@/hooks/useCoupon';

/** "Have a coupon?" — folded away until the shopper asks for it. */
export default function CouponBox({ coupon }: { coupon: ReturnType<typeof useCoupon> }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const apply = () => { if (typed.trim()) coupon.apply(typed); };

  if (coupon.applied) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
        <span className="flex min-w-0 items-center gap-2"><TicketPercent className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate"><b>{coupon.applied.code}</b> — ৳{coupon.applied.discount} ছাড় পেয়েছেন</span></span>
        <button type="button" aria-label="কুপন সরান" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          onClick={() => { coupon.remove(); setTyped(''); }}><X className="h-4 w-4" /></button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-dashed border-border">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium">
        <span className="flex items-center gap-2"><TicketPercent className="h-4 w-4 text-primary" />কুপন কোড আছে?</span>
        <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-1.5 px-3 pb-3">
          <div className="flex gap-2">
            <Input aria-label="কুপন কোড" className="h-11 rounded-lg text-base uppercase" placeholder="কুপন কোড লিখুন" value={typed} maxLength={40}
              onChange={(e) => setTyped(e.target.value)}
              // Enter must apply the code, not place the order.
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} />
            <Button type="button" variant="outline" className="h-11 shrink-0" disabled={!typed.trim() || coupon.checking} onClick={apply}>
              {coupon.checking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'প্রয়োগ করুন'}
            </Button>
          </div>
          {coupon.error && <p role="alert" className="text-sm text-destructive">{coupon.error}</p>}
        </div>
      )}
    </div>
  );
}
