import { useLanguage } from '@/contexts/LanguageContext';
import { ProductWithDetails } from '@/types/database';
import ProductCard from './ProductCard';
import { Skeleton } from '@/components/ui/skeleton';
import { PackageX } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ProductGridProps {
  products: ProductWithDetails[] | undefined;
  isLoading: boolean;
  title?: string;
  skeletonCount?: number;
  className?: string;
}

const ProductGrid = ({ products, isLoading, title, skeletonCount = 10, className }: ProductGridProps) => {
  const { t } = useLanguage();

  if (isLoading) {
    return (
    <div className={cn("grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-h-[400px]", className)}>
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <div key={i} className="space-y-2 border border-border overflow-hidden rounded-xl animate-pulse" style={{ animationDelay: `${i * 75}ms` }}>
            <Skeleton className="aspect-square" />
            <div className="p-3 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-9 w-full rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!products || products.length === 0) {
    return (
      <div className="text-center py-12 sm:py-16">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-muted mb-4">
          <PackageX className="h-7 w-7 text-muted-foreground" />
        </div>
        <p className="text-muted-foreground">
          {t('common.noProducts')}
        </p>
      </div>
    );
  }

  return (
    <div>
      {title && (
        <div className="mb-5">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">{title}</h2>
          <div className="h-[3px] w-12 bg-primary mt-2 rounded-full" />
        </div>
      )}
      <div className={cn("grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-h-[400px]", className)}>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </div>
  );
};

export default ProductGrid;
