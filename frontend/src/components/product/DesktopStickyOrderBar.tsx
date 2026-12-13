import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { cn } from '@/lib/utils';

interface DesktopStickyOrderBarProps {
  /** True once the in-page order button has scrolled out of view. */
  visible: boolean;
  name: string;
  imageUrl?: string;
  price: number;
  comparePrice?: number | null;
  quantity: number;
  maxQuantity: number;
  onQuantityChange: (quantity: number) => void;
  onBuyNow: () => void;
  disabled?: boolean;
}

/**
 * Tablet/desktop order bar pinned to the bottom of the screen while the
 * product's own price/order row is scrolled away. Phones keep MobileCTA.
 */
const DesktopStickyOrderBar = ({
  visible,
  name,
  imageUrl,
  price,
  comparePrice,
  quantity,
  maxQuantity,
  onQuantityChange,
  onBuyNow,
  disabled,
}: DesktopStickyOrderBarProps) => {
  const { t } = useLanguage();
  const { isCheckoutOpen } = useCart();
  const show = visible && !isCheckoutOpen;
  const hasDiscount = !!comparePrice && comparePrice > price;

  // Lets the footer and floating buttons make room for the bar.
  useEffect(() => {
    document.body.classList.toggle('pdp-bar-open', show);
    return () => document.body.classList.remove('pdp-bar-open');
  }, [show]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden={!show}
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-4 z-[90] hidden px-4 transition-all duration-300 md:block',
        show ? 'translate-y-0 opacity-100' : 'translate-y-[calc(100%+1rem)] opacity-0',
      )}
    >
      <div
        className={cn(
          'mx-auto flex max-w-3xl items-center gap-3 rounded-2xl border border-border bg-background/95 py-2.5 pl-2.5 pr-3 shadow-[0_12px_40px_-12px_hsl(var(--foreground)/0.35)] backdrop-blur-md lg:gap-4',
          show && 'pointer-events-auto',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {imageUrl && (
            <img
              src={imageUrl}
              alt=""
              className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover"
              width={48}
              height={48}
              loading="lazy"
              decoding="async"
            />
          )}
          <p className="line-clamp-1 min-w-0 text-sm font-semibold text-foreground lg:text-base">{name}</p>
        </div>

        <div className="flex shrink-0 items-baseline gap-2">
          <span className="price-hot text-xl font-extrabold tracking-tight lg:text-2xl">
            {t('common.taka')}{price}
          </span>
          {hasDiscount && (
            <span className="text-sm text-muted-foreground line-through">
              {t('common.taka')}{comparePrice}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center rounded-xl border border-border bg-background" role="group" aria-label={t('product.quantity')}>
          <button
            type="button"
            tabIndex={show ? 0 : -1}
            className="grid h-11 w-10 place-items-center rounded-l-xl text-foreground transition-colors hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
            onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
            disabled={disabled || quantity <= 1}
            aria-label="Decrease quantity"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-8 text-center text-base font-bold tabular-nums">{quantity}</span>
          <button
            type="button"
            tabIndex={show ? 0 : -1}
            className="grid h-11 w-10 place-items-center rounded-r-xl text-foreground transition-colors hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
            onClick={() => onQuantityChange(Math.min(maxQuantity, quantity + 1))}
            disabled={disabled || quantity >= maxQuantity}
            aria-label="Increase quantity"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <Button
          size="lg"
          tabIndex={show ? 0 : -1}
          className="bangla-cta cta-shine h-11 shrink-0 rounded-xl px-5 text-base lg:px-7 [&_svg]:size-5"
          onClick={onBuyNow}
          disabled={disabled}
        >
          <Zap />
          {t('product.buyNow')}
        </Button>
      </div>
    </div>,
    document.body,
  );
};

export default DesktopStickyOrderBar;
