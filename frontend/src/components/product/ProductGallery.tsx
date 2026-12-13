import { useState, useCallback } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Play, ZoomIn, X, Cpu } from 'lucide-react';
import { ProductImage } from '@/types/database';
import ProductVideo from './ProductVideo';
import ProductOfferBadges from './ProductOfferBadges';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';

interface ProductGalleryProps {
  images: ProductImage[];
  videoUrl?: string | null;
  productName: string;
  discountPercent?: number;
  freeDelivery?: boolean;
  bogo?: boolean;
}

const ProductGallery = ({ images, videoUrl, productName, discountPercent, freeDelivery = false, bogo = false }: ProductGalleryProps) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const isMobile = useIsMobile();
  
  const hasVideo = !!videoUrl;
  const totalItems = images.length + (hasVideo ? 1 : 0);
  const isVideoSelected = hasVideo && selectedIndex === 0;
  const getImageIndex = (index: number) => hasVideo ? index - 1 : index;
  
  const handlePrev = useCallback(() => {
    setSelectedIndex((prev) => (prev - 1 + totalItems) % totalItems);
  }, [totalItems]);
  
  const handleNext = useCallback(() => {
    setSelectedIndex((prev) => (prev + 1) % totalItems);
  }, [totalItems]);
  
  const handleThumbnailClick = (index: number) => {
    setSelectedIndex(index);
  };
  
  const handleZoom = () => {
    if (!isVideoSelected) setIsZoomOpen(true);
  };

  // Touch handling
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const minSwipeDistance = 50;

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };
  const onTouchMove = (e: React.TouchEvent) => setTouchEnd(e.targetTouches[0].clientX);
  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    if (distance > minSwipeDistance) handleNext();
    if (distance < -minSwipeDistance) handlePrev();
  };

  const thumbnails = (
    <>
      {hasVideo && (
        <button
          onClick={() => handleThumbnailClick(0)}
          className={cn(
            "flex-shrink-0 rounded-lg overflow-hidden border-2 transition-colors relative",
            isMobile ? "w-16 h-16" : "w-20 h-20",
            selectedIndex === 0 ? "border-primary" : "border-transparent hover:border-muted-foreground/30"
          )}
        >
          {images[0] ? (
            <img src={images[0].image_url} alt="Video" className="w-full h-full object-cover opacity-70" loading="lazy" decoding="async" width={64} height={64} />
          ) : (
            <div className="w-full h-full bg-muted" />
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <Play className="h-5 w-5 text-white fill-white" />
          </div>
        </button>
      )}
      {images.map((image, index) => {
        const thumbIdx = hasVideo ? index + 1 : index;
        return (
          <button
            key={image.id}
            onClick={() => handleThumbnailClick(thumbIdx)}
            className={cn(
              "flex-shrink-0 rounded-lg overflow-hidden border-2 transition-colors",
              isMobile ? "w-16 h-16" : "w-20 h-20",
              selectedIndex === thumbIdx ? "border-primary" : "border-transparent hover:border-muted-foreground/30"
            )}
          >
            <img src={image.image_url} alt={`${productName} ${index + 1}`} className="w-full h-full object-cover" loading="lazy" decoding="async" width={64} height={64} />
          </button>
        );
      })}
    </>
  );

  return (
    <div className="space-y-3">
      {/* Main Display */}
      <div 
        className="relative aspect-square overflow-hidden rounded-xl bg-muted"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {isVideoSelected && videoUrl ? (
          <ProductVideo url={videoUrl} autoPlay className="w-full h-full object-cover" />
        ) : images.length > 0 ? (
          <img
            src={images[getImageIndex(selectedIndex)]?.image_url}
            alt={`${productName} - Aziz Bazar`}
            className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 hover:scale-105"
            loading="eager"
            decoding="async"
            width={600}
            height={600}
            onClick={handleZoom}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted">
            <Cpu className="h-16 w-16 text-muted-foreground/20" />
          </div>
        )}
        
        {totalItems > 1 && (
          <>
            <Button variant="ghost" size="icon" className="absolute left-2 top-1/2 -translate-y-1/2 bg-background/80 hover:bg-background/90 hidden md:flex" onClick={handlePrev}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button variant="ghost" size="icon" className="absolute right-2 top-1/2 -translate-y-1/2 bg-background/80 hover:bg-background/90 hidden md:flex" onClick={handleNext}>
              <ChevronRight className="h-5 w-5" />
            </Button>
          </>
        )}
        
        {!isVideoSelected && images.length > 0 && (
          <Button variant="ghost" size="icon" className="absolute top-2 right-2 bg-background/80 hover:bg-background/90" onClick={handleZoom}>
            <ZoomIn className="h-4 w-4" />
          </Button>
        )}
        
        <ProductOfferBadges
          className="absolute z-10 top-3 left-3 right-14 sm:top-4 sm:left-4"
          discountPercent={discountPercent ?? 0}
          freeDelivery={freeDelivery}
          bogo={bogo}
        />
        
        {/* Mobile dots */}
        {totalItems > 1 && isMobile && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
            {Array.from({ length: totalItems }).map((_, i) => (
              <button
                key={i}
                onClick={() => handleThumbnailClick(i)}
                className={cn("w-2 h-2 rounded-full transition-colors", i === selectedIndex ? "bg-primary" : "bg-background/60")}
              />
            ))}
          </div>
        )}
      </div>
      
      {/* Thumbnails: one row under the main image on every device */}
      {totalItems > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
          {thumbnails}
        </div>
      )}
      
      {/* Zoom Modal */}
      <Dialog open={isZoomOpen} onOpenChange={setIsZoomOpen}>
        <DialogContent className="max-w-4xl w-full p-0 bg-black/95">
          <Button variant="ghost" size="icon" className="absolute top-2 right-2 z-10 text-white hover:bg-white/20" onClick={() => setIsZoomOpen(false)}>
            <X className="h-5 w-5" />
          </Button>
          {!isVideoSelected && images[getImageIndex(selectedIndex)] && (
            <img src={images[getImageIndex(selectedIndex)].image_url} alt={productName} className="w-full h-auto max-h-[90vh] object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProductGallery;
