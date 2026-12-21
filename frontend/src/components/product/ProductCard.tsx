import { isBogoActive } from '@/lib/bogo';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { ProductWithDetails } from '@/types/database';
import SizeSelectionModal from './SizeSelectionModal';
import ProductOfferBadges from './ProductOfferBadges';
import { Zap, Cpu, ShoppingCart } from 'lucide-react';

interface ProductCardProps {
  product: ProductWithDetails;
}

const ProductCard = ({ product }: ProductCardProps) => {
  const [showModal, setShowModal] = useState(false);
  const [modalIntent, setModalIntent] = useState<'cart' | 'buy'>('buy');
  const [isHovered, setIsHovered] = useState(false);
  const { t } = useLanguage();
  const { addItem, setCheckoutOpen } = useCart();
  const navigate = useNavigate();

  const name = product.name_en;
  const mainImage = product.images?.[0]?.image_url;
  const secondImage = product.images?.[1]?.image_url;
  const hasDiscount = product.compare_price && product.compare_price > product.price;
  const discountPercent = hasDiscount
    ? Math.round(((product.compare_price! - product.price) / product.compare_price!) * 100)
    : 0;
  const saveAmount = hasDiscount ? product.compare_price! - product.price : 0;

  const isNew = product.created_at
    ? (Date.now() - new Date(product.created_at).getTime()) < 7 * 24 * 60 * 60 * 1000
    : false;

  const totalStock = (product.variants || []).reduce((acc, v) => acc + v.stock, 0);

  const canSkipModal = (): { skip: boolean; color?: string } => {
    const variants = product.variants || [];
    if (variants.length === 0) return { skip: true };
    const inStock = variants.filter(v => v.stock > 0);
    if (inStock.length === 0) return { skip: true };
    const hasColors = inStock.some(v => v.color_id);
    if (!hasColors) return { skip: true };
    const uniqueColors = [...new Set(inStock.filter(v => v.color).map(v => v.color!.name))];
    if (uniqueColors.length === 1) return { skip: true, color: uniqueColors[0] };
    return { skip: false };
  };

  // Buy Now adds the item and opens checkout; Add to Cart adds it silently so browsing continues.
  const directAdd = (color: string | undefined, intent: 'cart' | 'buy') => {
    const colorData = color ? product.variants?.find(v => v.color?.name === color)?.color : null;
    addItem({
      productId: product.id,
      productName: product.name_en,
      price: product.price,
      color,
      colorHex: colorData?.hex_code,
      quantity: 1,
      imageUrl: mainImage,
    });
    if (intent === 'buy') {
      setCheckoutOpen(true);
    } else {
      toast.success(`${name} added to cart`);
    }
  };

  const handleBuyNow = () => {
    const { skip, color } = canSkipModal();
    if (skip) { directAdd(color, 'buy'); return; }
    setModalIntent('buy');
    setShowModal(true);
  };

  const handleAddToCart = () => {
    const { skip, color } = canSkipModal();
    if (skip) { directAdd(color, 'cart'); return; }
    setModalIntent('cart');
    setShowModal(true);
  };

  const handleModalSelect = (_size: string, quantity: number, color?: string) => {
    const colorData = color ? product.variants?.find(v => v.color?.name === color)?.color : null;
    addItem({
      productId: product.id,
      productName: product.name_en,
      price: product.price,
      color,
      colorHex: colorData?.hex_code,
      quantity,
      imageUrl: mainImage,
    });
    setShowModal(false);
    if (modalIntent === 'buy') {
      setCheckoutOpen(true);
    } else {
      toast.success(`${name} added to cart`);
    }
  };

  return (
    <>
      <div
        className="group relative bg-card border border-border overflow-hidden transition-all duration-300 shadow-sm hover:shadow-lg hover:border-primary/20 hover:-translate-y-0.5 rounded-xl"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Image */}
        <div
          className="relative aspect-square overflow-hidden cursor-pointer bg-muted/30"
          onClick={() => navigate(`/product/${product.slug}`)}
        >
          {mainImage ? (
            <>
              <img
                src={mainImage}
                alt={name}
                className={`w-full h-full object-cover transition-all duration-500 ${secondImage ? 'group-hover:opacity-0 group-hover:scale-105' : 'group-hover:scale-105'}`}
                loading="lazy"
                decoding="async"
                width={400}
                height={400}
              />
              {secondImage && isHovered && (
                <img
                  src={secondImage}
                  alt={`${name} - alternate view`}
                  className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-all duration-500 scale-105 group-hover:scale-100"
                  loading="lazy"
                  decoding="async"
                  width={400}
                  height={400}
                />
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-muted to-muted/60">
              <Cpu className="h-12 w-12 text-muted-foreground/15" />
            </div>
          )}

          {/* Badges */}
          <div className="absolute z-10 top-2 left-2 right-2 flex flex-col items-start gap-1">
            <ProductOfferBadges
              size="sm"
              discountPercent={hasDiscount ? discountPercent : 0}
              freeDelivery={!!product.free_delivery}
              bogo={isBogoActive(product as any)}
            />
            {isNew && !hasDiscount && (
              <span className="bg-primary text-primary-foreground text-[10px] sm:text-xs font-bold px-2.5 py-0.5 rounded-full">
                NEW
              </span>
            )}
          </div>

          {totalStock === 0 && (
            <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
              <span className="text-muted-foreground font-semibold text-sm bg-background px-4 py-2 border border-border rounded-lg">
                {t('product.outOfStock')}
              </span>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="p-3 sm:p-4 space-y-2">
          <h3
            className="font-medium text-sm sm:text-base line-clamp-2 cursor-pointer hover:text-primary transition-colors leading-snug min-h-[2.5em]"
            onClick={() => navigate(`/product/${product.slug}`)}
          >
            {name}
          </h3>

          {/* Price row */}
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-lg sm:text-xl font-bold text-primary">
              <span className="text-sm font-medium">{t('common.taka')}</span>{product.price}
            </span>
            {hasDiscount && (
              <>
                <span className="text-xs sm:text-sm text-muted-foreground line-through">
                  {t('common.taka')}{product.compare_price}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-primary">
                  Save {t('common.taka')}{saveAmount}
                </span>
              </>
            )}
          </div>

          <div className="space-y-1.5 pt-0.5">
            <Button
              onClick={handleAddToCart}
              variant="outline"
              className="w-full h-9 px-2 text-xs sm:text-sm font-semibold rounded-lg active:scale-[0.97] transition-transform"
              disabled={totalStock === 0}
            >
              <ShoppingCart className="hidden h-3.5 w-3.5 sm:inline-block" aria-hidden />
              {t('product.addToCart')}
            </Button>
            <Button
              onClick={handleBuyNow}
              className="bangla-cta w-full h-10 px-2 text-sm sm:text-base font-semibold rounded-lg active:scale-[0.97] transition-transform"
              disabled={totalStock === 0}
            >
              <Zap className="hidden h-4 w-4 sm:inline-block" aria-hidden />
              {t('product.buyNow')}
            </Button>
          </div>
        </div>
      </div>

      <SizeSelectionModal
        open={showModal}
        onOpenChange={setShowModal}
        variants={product.variants || []}
        onSelect={handleModalSelect}
        productName={name}
        productPrice={product.price}
        productImage={mainImage}
      />
    </>
  );
};

export default ProductCard;
