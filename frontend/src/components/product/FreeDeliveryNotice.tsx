import { Truck, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FreeDeliveryNoticeProps {
  /** Slim one-line strip used above the mobile Buy Now bar. */
  compact?: boolean;
  className?: string;
}

export default function FreeDeliveryNotice({ compact = false, className }: FreeDeliveryNoticeProps) {
  if (compact) {
    return (
      <div lang="bn" className={cn('checkout-bangla-heading free-delivery-card flex items-center gap-2 px-3 py-1.5', className)}>
        <Truck className="free-delivery-truck h-4 w-4 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-[13px] font-semibold">
          এই পণ্যে <span className="font-extrabold">ফ্রি ডেলিভারি</span> — সারা বাংলাদেশে
        </p>
        <span className="free-delivery-stamp shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold">চার্জ ৳০</span>
        <span className="free-delivery-road" aria-hidden />
      </div>
    );
  }

  return (
    <div lang="bn" className={cn('checkout-bangla-heading free-delivery-card flex items-center gap-3 rounded-xl px-4 py-3.5', className)}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-background/20 ring-2 ring-background/30">
        <Truck className="free-delivery-truck h-6 w-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-lg font-extrabold leading-tight">
          ফ্রি ডেলিভারি!
          <Sparkles className="h-4 w-4 animate-pulse" aria-hidden />
        </p>
        <p className="mt-0.5 text-sm leading-snug opacity-95">ঢাকার ভিতরে ও বাইরে — সারা বাংলাদেশে কোনো ডেলিভারি চার্জ নেই</p>
      </div>
      <span className="free-delivery-stamp grid h-14 w-14 shrink-0 place-items-center rounded-full text-center leading-none">
        <span>
          <span className="block text-lg font-black">৳০</span>
          <span className="block text-[10px] font-bold">চার্জ</span>
        </span>
      </span>
      <span className="free-delivery-road" aria-hidden />
    </div>
  );
}
