import { useRef, useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useCategoryTree } from '@/hooks/useCategoryTree';
import { Grid3X3, ChevronLeft, ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

const AUTO_SLIDE_INTERVAL = 4000;

const CategoryShowcase = () => {
  const { data: categories, isLoading } = useCategoryTree();
  const scrollRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  const scrollBy = useCallback((direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.7;
    const maxLeft = el.scrollWidth - el.clientWidth;
    let next: number;
    if (direction === 'right') {
      next = el.scrollLeft >= maxLeft - 4 ? 0 : el.scrollLeft + amount;
    } else {
      next = el.scrollLeft <= 4 ? maxLeft : el.scrollLeft - amount;
    }
    el.scrollTo({ left: next, behavior: 'smooth' });
  }, []);

  // Auto-slide: pauses while the user hovers or scrolls the strip.
  useEffect(() => {
    if (!categories || categories.length === 0) return;
    const id = window.setInterval(() => {
      if (hoveredRef.current) return;
      scrollBy('right');
    }, AUTO_SLIDE_INTERVAL);
    return () => window.clearInterval(id);
  }, [categories, scrollBy]);

  useEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [categories, updateScrollState]);

  if (isLoading) {
    return (
      <section className="py-6 sm:py-8">
        <div className="container mx-auto px-4">
          <div className="relative">
            <div className="flex gap-3 sm:gap-4 overflow-hidden">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="w-32 sm:w-40 aspect-[4/5] shrink-0 rounded-2xl" />
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const displayCategories = categories && categories.length > 0 ? categories : [];

  if (displayCategories.length === 0) return null;

  return (
    <section className="py-6 sm:py-8">
      <div className="container mx-auto px-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight mb-4">Shop by Category</h2>
        <div className="relative">
          <div
            ref={scrollRef}
            onScroll={updateScrollState}
            onMouseEnter={() => { hoveredRef.current = true; }}
            onMouseLeave={() => { hoveredRef.current = false; }}
            onTouchStart={() => { hoveredRef.current = true; }}
            onTouchEnd={() => {
              // Resume auto-slide shortly after a touch swipe ends.
              window.setTimeout(() => { hoveredRef.current = false; }, 4000);
            }}
            className="flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory pb-2 scrollbar-hide"
          >
            {displayCategories.map((category) => (
              <Link
                key={category.id}
                to={`/shop?category=${category.slug}`}
                className="group relative shrink-0 snap-start w-32 sm:w-40"
              >
                <div className="relative w-full aspect-[4/5] overflow-hidden rounded-2xl border border-border hover:border-primary/30 hover:shadow-lg transition-all duration-300 bg-muted">
                  {category.image_url ? (
                    <img
                      src={category.image_url}
                      alt={category.name_en}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                      loading="lazy"
                      decoding="async"
                      width={144}
                      height={180}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-muted to-muted/50">
                      <Grid3X3 className="h-10 w-10 text-muted-foreground/15" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-foreground/70 via-foreground/10 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-3">
                    <p className="text-sm font-bold text-white leading-tight line-clamp-2">
                      {category.name_en}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          <button
            type="button"
            onClick={() => scrollBy('left')}
            aria-label="Previous categories"
            className={`absolute left-2 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/90 shadow-md text-foreground hover:bg-background transition-colors ${canScrollLeft ? '' : 'opacity-40 pointer-events-none'}`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy('right')}
            aria-label="Next categories"
            className={`absolute right-2 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/90 shadow-md text-foreground hover:bg-background transition-colors ${canScrollRight ? '' : 'opacity-40 pointer-events-none'}`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default CategoryShowcase;
