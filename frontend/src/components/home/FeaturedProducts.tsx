import { Link } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { useProducts } from '@/hooks/useProducts';
import ProductGrid from '@/components/product/ProductGrid';
import { ArrowRight } from 'lucide-react';

const FeaturedProducts = () => {
  const { t } = useLanguage();
  const { data: products, isLoading } = useProducts({ featured: true, limit: 8 });

  return (
    <section className="py-8 sm:py-10">
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">{t('home.featured')}</h2>
            <p className="text-sm text-muted-foreground mt-0.5">Handpicked products just for you</p>
            <div className="h-[3px] w-12 bg-primary mt-2 rounded-full" />
          </div>
          <Link to="/shop" className="text-sm font-semibold text-foreground bg-muted hover:bg-muted/80 px-4 py-2 rounded-full flex items-center gap-1.5 transition-colors">
            {t('common.viewAll')}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <ProductGrid products={products} isLoading={isLoading} skeletonCount={8} />
      </div>
    </section>
  );
};

export default FeaturedProducts;
