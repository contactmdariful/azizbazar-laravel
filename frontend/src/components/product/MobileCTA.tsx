import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { Zap } from 'lucide-react';
import { createPortal } from 'react-dom';
import FreeDeliveryNotice from './FreeDeliveryNotice';

interface MobileCTAProps {
  price: number;
  comparePrice?: number | null;
  onBuyNow: () => void;
  disabled?: boolean;
  freeDelivery?: boolean;
}

const MobileCTA = ({ price, comparePrice, onBuyNow, disabled, freeDelivery = false }: MobileCTAProps) => {
  const { t } = useLanguage();
  const { isCheckoutOpen } = useCart();
  
  const hasDiscount = !!comparePrice && comparePrice > price;
  const saving = hasDiscount ? comparePrice! - price : 0;
  const discountPercent = hasDiscount ? Math.round((saving / comparePrice!) * 100) : 0;

  if (isCheckoutOpen) return null;

  const cta = (
    <div
      className="fixed left-0 right-0 bottom-0 z-[100] bg-background border-t shadow-lg md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {freeDelivery && <FreeDeliveryNotice compact />}
      <div className="flex items-center gap-2.5 px-3 py-2.5 min-[380px]:gap-3 min-[380px]:px-4">
        {/* Price with highlighted discount */}
        <div className="min-w-0 flex-1 leading-none">
          <div className="flex items-center gap-1.5">
            <span className="price-hot text-[26px] font-extrabold tracking-tight">
              {t('common.taka')}{price}
            </span>
            {hasDiscount && (
              <span className="offer-badge offer-badge--sale shrink-0 px-2 py-0.5 text-[11px]">
                {discountPercent}% ছাড়
              </span>
            )}
          </div>
          {hasDiscount && (
            <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-xs">
              <span className="text-muted-foreground line-through">{t('common.taka')}{comparePrice}</span>
              <span className="font-bold text-whatsapp">{t('common.taka')}{saving} সাশ্রয়</span>
            </div>
          )}
        </div>

        {/* Direct order button */}
        <Button
          size="lg"
          className="bangla-cta cta-shine h-12 shrink-0 rounded-xl px-4 text-base min-[380px]:px-5 [&_svg]:size-5"
          onClick={onBuyNow}
          disabled={disabled}
        >
          <Zap />
          {t('product.buyNow')}
        </Button>
      </div>
    </div>
  );

  // PullToRefresh wraps page content in a transformed container, which breaks `position: fixed`.
  // Rendering via portal ensures the CTA is fixed to the viewport (not the transformed content).
  if (typeof document === 'undefined') return null;
  return createPortal(cta, document.body);
};

export default MobileCTA;
