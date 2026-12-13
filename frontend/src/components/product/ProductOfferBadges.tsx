import { Gift, Truck, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ProductOfferBadgesProps {
  discountPercent?: number;
  freeDelivery?: boolean;
  bogo?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

/** Eye-catching discount / free delivery / BOGO badges shown over product images. */
const ProductOfferBadges = ({ discountPercent = 0, freeDelivery = false, bogo = false, size = 'md', className }: ProductOfferBadgesProps) => {
  const hasDiscount = discountPercent > 0;
  if (!hasDiscount && !freeDelivery && !bogo) return null;

  const pill = size === 'sm'
    ? 'text-[10px] sm:text-xs px-2 py-1'
    : 'text-xs sm:text-sm px-3 py-1.5';
  const icon = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5 sm:h-4 sm:w-4';

  return (
    <div className={cn('pointer-events-none flex flex-col items-start gap-1.5', className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        {hasDiscount && (
          <span className={cn('offer-badge offer-badge--sale', pill)}>
            <Zap className={cn(icon, 'offer-badge__zap fill-current')} aria-hidden />
            {discountPercent}% ছাড়
          </span>
        )}
        {bogo && (
          <span className={cn('offer-badge offer-badge--sale', pill)}>
            <Gift className={cn(icon, 'offer-badge__zap')} aria-hidden />
            ১টি কিনলে ১টি ফ্রি
          </span>
        )}
        {freeDelivery && (
          <span className={cn('offer-badge offer-badge--free', pill)}>
            <Truck className={cn(icon, 'offer-badge__truck')} aria-hidden />
            ফ্রি ডেলিভারি
          </span>
        )}
      </div>
    </div>
  );
};

export default ProductOfferBadges;
