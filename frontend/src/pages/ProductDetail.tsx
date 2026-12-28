import { isBogoActive } from '@/lib/bogo';
import { trackAd } from '@/lib/trackingHub';
import BogoOfferBox from '@/components/product/BogoOfferBox';
import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';

import { CrossSellSection, OfferTimer, ProductFaq, ProductHighlights, QuantityOffer, type ProductExtraFields } from '@/components/product/ProductExtras';
import { normalizeTiers } from '@/lib/quantityTiers';
import { useProduct } from '@/hooks/useProducts';
import { useProductVariants } from '@/hooks/useProductVariants';
import { useActiveColors } from '@/hooks/useColors';
import { useProductSpecifications } from '@/hooks/useProductSpecifications';
import { Skeleton } from '@/components/ui/skeleton';
import { Minus, Plus, Zap, Check, ShoppingCart } from 'lucide-react';
import ProductGallery from '@/components/product/ProductGallery';
import MobileCTA from '@/components/product/MobileCTA';
import DesktopStickyOrderBar from '@/components/product/DesktopStickyOrderBar';
import SEOHead from '@/components/common/SEOHead';
import { toast } from 'sonner';
import { trackMetaEvent } from '@/lib/metaPixel';
import DOMPurify from 'dompurify';
import FreeDeliveryNotice from '@/components/product/FreeDeliveryNotice';
import PurchaseInfo from '@/components/product/PurchaseInfo';
// Description sits above the fold on desktop, so it ships with the page (no second download).
import ProductTabs from '@/components/product/ProductTabs';

// Lazy load below-the-fold components
const RelatedProducts = lazy(() => import('@/components/product/RelatedProducts'));

const ProductDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { addItem, setCheckoutOpen } = useCart();
  const { data: product, isLoading } = useProduct(slug || '');
  const { data: variants = [] } = useProductVariants(product?.id || '');
  const { data: globalColors = [] } = useActiveColors();
  const { data: specifications = [] } = useProductSpecifications(product?.id || '');
  
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  // Desktop sticky order bar appears once the in-page price/order row scrolls under the header.
  const [orderRowEl, setOrderRowEl] = useState<HTMLDivElement | null>(null);
  const [orderRowPassed, setOrderRowPassed] = useState(false);

  useEffect(() => {
    if (!orderRowEl) return;
    // Re-check on every scroll/resize frame: the bar shows once the order row has slid
    // under the sticky header (measured live, since its height differs per screen).
    let frame = 0;
    const check = () => {
      frame = 0;
      const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      setOrderRowPassed(orderRowEl.getBoundingClientRect().bottom <= Math.max(headerBottom, 0) + 4);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    check();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [orderRowEl]);

  const name = product?.name_en || '';
  const description = product?.description_en || '';
  const productImages = product?.images || [];
  const productCategories = product?.categories || [];
  const categoryIds = productCategories.map(c => c.id);
  
  const hasDiscount = product?.compare_price && product.compare_price > product.price;
  const discountPercent = hasDiscount && product
    ? Math.round(((product.compare_price! - product.price) / product.compare_price!) * 100)
    : 0;

  const hasVariants = variants.length > 0;

  const availableColors = useMemo(() => {
    if (hasVariants) {
      const colorNames = [...new Set(variants.filter(v => v.color).map(v => v.color!.name))];
      return globalColors.filter(c => colorNames.includes(c.name));
    }
    return [];
  }, [hasVariants, variants, globalColors]);

  const hasColors = availableColors.length > 0;

  const getColorStock = (colorName: string): number => {
    if (hasVariants) {
      return variants
        .filter(v => v.color?.name === colorName)
        .reduce((sum, v) => sum + v.stock, 0);
    }
    return 0;
  };

  const MAX_ORDER_QTY = 10;

  const selectedStock = selectedColor 
    ? getColorStock(selectedColor) 
    : hasVariants
      ? variants.reduce((sum, v) => sum + v.stock, 0)
      : 0;

  // Same rule as product cards: stock comes only from inventory variants.
  // A product with no stock entries is out of stock everywhere.
  const totalStock = hasVariants
    ? variants.reduce((sum, v) => sum + v.stock, 0)
    : 0;

  const selectedColorData = selectedColor 
    ? globalColors.find(c => c.name === selectedColor) 
    : null;

  // Fire ViewContent event
  useEffect(() => {
    if (product) {
      trackMetaEvent('ViewContent', {
        content_ids: [product.id],
        content_name: product.name_en,
        content_type: 'product',
        value: product.price,
        currency: 'BDT',
        content_category: productCategories.length > 0 ? productCategories[0].name_en : undefined,
      });
      trackAd('view_item', { value: product.price, items: [{ id: product.id, name: product.name_en, price: product.price }] });
    }
  }, [product?.id]);

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8">
          <Skeleton className="h-4 w-48 mb-6" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Skeleton className="aspect-square rounded-lg" />
            <div className="space-y-4">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-6 w-1/4" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  if (!product) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold mb-4">Product not found</h1>
          <Button onClick={() => navigate('/shop')}>Back to Shop</Button>
        </div>
      </Layout>
    );
  }

  // Ordering is open whenever there is stock; a missing colour choice is prompted on click.
  const orderDisabled = totalStock === 0;

  const handleBuyNow = () => {
    if (hasColors && !selectedColor) {
      toast.error('Please select a color');
      return;
    }
    
    addItem({
      productId: product.id,
      productName: product.name_en,
      price: product.price,
      color: selectedColor || undefined,
      colorHex: selectedColorData?.hex_code,
      quantity: quantity,
      imageUrl: productImages[0]?.image_url,
      basePrice: product.price,
      tiers: normalizeTiers((product as ProductExtraFields).quantity_tiers),
    });
    setCheckoutOpen(true);
  };

  const handleAddToCart = () => {
    if (hasColors && !selectedColor) {
      toast.error('Please select a color');
      return;
    }

    addItem({
      productId: product.id,
      productName: product.name_en,
      price: product.price,
      color: selectedColor || undefined,
      colorHex: selectedColorData?.hex_code,
      quantity: quantity,
      imageUrl: productImages[0]?.image_url,
      basePrice: product.price,
      tiers: normalizeTiers((product as ProductExtraFields).quantity_tiers),
    });
    toast.success(`${product.name_en} added to cart`);
  };

  const productJsonLd = product ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name_en,
    description: product.description_en || product.name_en,
    ...(productImages[0] && { image: productImages[0].image_url }),
    ...(product.sku && { sku: product.sku }),
    url: `${typeof window !== 'undefined' ? window.location.origin : ''}/product/${product.slug}`,
    offers: {
      '@type': 'Offer',
      price: product.price,
      priceCurrency: 'BDT',
      availability: totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${typeof window !== 'undefined' ? window.location.origin : ''}/product/${product.slug}`,
    },
  } : undefined;

  return (
    <Layout hideMobileNav>
      
      {product && (
        <SEOHead
          title={`${product.name_en} - Aziz Bazar`}
          description={(product.description_en || product.name_en).substring(0, 160)}
          canonicalPath={`/product/${product.slug}`}
          ogImage={productImages[0]?.image_url}
          ogType="product"
          jsonLd={productJsonLd}
        />
      )}
      <div className="container mx-auto px-4 py-4 md:py-8 pb-36 md:pb-8">
        <BogoOfferBox product={product as any} compact />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-12 md:mt-2">
          {/* Gallery stays in view on desktop while the description is read */}
          <div className="lg:sticky lg:top-[var(--pdp-sticky-top,10.5rem)] lg:self-start">
            <ProductGallery
              images={productImages}
              videoUrl={product.video_url}
              productName={name}
              discountPercent={discountPercent}
              freeDelivery={!!product.free_delivery}
              bogo={isBogoActive(product as any)}
            />
          </div>

          <div className="space-y-5">
            <div>
              <h1 className="text-2xl md:text-3xl font-bold mb-2">{name}</h1>
              

              {/* Price with stock status on the right */}
              <div className="flex items-center justify-between gap-3 mt-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="price-hot text-[2.5rem] font-extrabold leading-none tracking-tight md:text-5xl">
                    {t('common.taka')}{product.price}
                  </span>
                  {hasDiscount && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="text-lg font-medium text-muted-foreground line-through md:text-xl">
                        {t('common.taka')}{product.compare_price}
                      </span>
                      <span className="offer-badge offer-badge--sale px-3 py-1 text-sm md:text-base">
                        {discountPercent}% ছাড়
                      </span>
                      <span className="text-sm font-bold text-whatsapp md:text-base">
                        {t('common.taka')}{product.compare_price! - product.price} সাশ্রয়
                      </span>
                    </div>
                  )}
                </div>
                {totalStock > 0 ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    <Check className="h-4 w-4" aria-hidden />
                    {t('product.inStock')}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-destructive/10 px-3 py-1 text-sm font-semibold text-destructive">
                    {t('product.outOfStock')}
                  </span>
                )}
              </div>
            </div>


            <ProductHighlights product={product as ProductExtraFields} />
            <OfferTimer endsAt={(product as ProductExtraFields).offer_ends_at} />
            {product.free_delivery && <FreeDeliveryNotice />}
            <BogoOfferBox product={product as any} />
            <PurchaseInfo />
            <QuantityOffer price={product.price} tiers={(product as ProductExtraFields).quantity_tiers} quantity={quantity}
              onPick={(q) => setQuantity(Math.max(1, Math.min(selectedStock || q, q)))} />

            {/* Color Selection */}
            {hasColors && (
              <div className="space-y-3">
                <h3 className="font-semibold">Select Color</h3>
                <div className="flex flex-wrap gap-2">
                  {availableColors.map((color) => {
                    const stock = getColorStock(color.name);
                    const isAvailable = stock > 0;
                    const isSelected = selectedColor === color.name;
                    
                    return (
                      <button
                        key={color.id}
                        disabled={!isAvailable}
                        onClick={() => {
                          setSelectedColor(color.name);
                          setQuantity(1);
                        }}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border-2 transition-all ${
                          isSelected 
                            ? 'border-primary bg-primary/10' 
                            : 'border-border hover:border-primary/50'
                        } ${!isAvailable ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border shadow-sm"
                          style={{ backgroundColor: color.hex_code }}
                        />
                        <span className="text-sm font-medium">{color.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity box + direct order button */}
            <div ref={setOrderRowEl} className="flex items-stretch gap-3">
              <div
                className="flex shrink-0 items-center rounded-xl border border-border bg-background"
                role="group"
                aria-label={t('product.quantity')}
              >
                <button
                  type="button"
                  className="grid h-12 w-11 sm:h-14 sm:w-12 place-items-center rounded-l-xl text-foreground transition-colors hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  disabled={orderDisabled || quantity <= 1}
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-9 sm:w-10 text-center text-lg font-bold tabular-nums" aria-live="polite">
                  {quantity}
                </span>
                <button
                  type="button"
                  className="grid h-12 w-11 sm:h-14 sm:w-12 place-items-center rounded-r-xl text-foreground transition-colors hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
                  onClick={() => setQuantity(Math.min(selectedStock, quantity + 1))}
                  disabled={orderDisabled || quantity >= selectedStock}
                  aria-label="Increase quantity"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-1 min-w-0 gap-2 sm:gap-3">
                <Button
                  size="lg"
                  variant="outline"
                  className="flex-1 min-w-0 h-12 sm:h-14 rounded-xl px-2 sm:px-3 text-sm sm:text-base [&_svg]:size-5 active:translate-y-px"
                  disabled={orderDisabled}
                  onClick={handleAddToCart}
                >
                  <ShoppingCart />
                  <span className="hidden sm:inline">{t('product.addToCart')}</span>
                </Button>
                <Button
                  size="lg"
                  className="bangla-cta cta-shine flex-1 min-w-0 h-12 sm:h-14 rounded-xl px-2 sm:px-3 text-sm sm:text-base shadow-sm [&_svg]:size-5 active:translate-y-px"
                  disabled={orderDisabled}
                  onClick={handleBuyNow}
                >
                  <Zap />
                  {t('product.buyNow')}
                </Button>
              </div>
            </div>

            {/* Description + specifications sit right under the order button */}
            <div className="pt-2 lg:pt-3">
              <ProductTabs
                description={description}
                specifications={specifications}
              />
            </div>
            <ProductFaq product={product as ProductExtraFields} />
            <CrossSellSection ids={(product as ProductExtraFields).cross_sell_ids} />
          </div>
        </div>


        {categoryIds.length > 0 && (
          <Suspense fallback={<Skeleton className="h-48 w-full mt-6" />}>
            <RelatedProducts 
              productId={product.id} 
              categoryIds={categoryIds} 
            />
          </Suspense>
        )}
      </div>

      <DesktopStickyOrderBar
        visible={orderRowPassed}
        name={name}
        imageUrl={productImages[0]?.image_url}
        price={product.price}
        comparePrice={product.compare_price}
        quantity={quantity}
        maxQuantity={selectedStock}
        onQuantityChange={setQuantity}
        onBuyNow={handleBuyNow}
        disabled={orderDisabled}
      />

      <MobileCTA
        price={product.price}
        comparePrice={product.compare_price}
        onBuyNow={handleBuyNow}
        disabled={orderDisabled}
        freeDelivery={!!product.free_delivery}
      />
    </Layout>
  );
};

export default ProductDetail;
