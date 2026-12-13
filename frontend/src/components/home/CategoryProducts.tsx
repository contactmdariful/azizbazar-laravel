import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useCategories } from '@/hooks/useCategories';
import { useProducts } from '@/hooks/useProducts';
import { groupHomepageProducts } from '@/lib/category-products';
import ProductGrid from '@/components/product/ProductGrid';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const CategoryProducts = () => {
  const categoriesQuery = useCategories();
  const productsQuery = useProducts();
  const groups = useMemo(() => groupHomepageProducts(
    categoriesQuery.data ?? [], productsQuery.data ?? [],
  ), [categoriesQuery.data, productsQuery.data]);

  if (categoriesQuery.isLoading || productsQuery.isLoading) {
    return (
      <section className="py-8 sm:py-10" aria-label="Loading category products">
        <div className="container mx-auto px-4">
          <Skeleton className="h-7 w-48 mb-6" />
          <ProductGrid products={undefined} isLoading skeletonCount={10} className="lg:grid-cols-5" />
        </div>
      </section>
    );
  }

  if (categoriesQuery.isError || productsQuery.isError) {
    return (
      <section className="container mx-auto px-4 py-8" role="alert">
        <p className="text-muted-foreground mb-3">Products could not be loaded.</p>
        <Button variant="outline" onClick={() => {
          void categoriesQuery.refetch();
          void productsQuery.refetch();
        }}><RefreshCw /> Try again</Button>
      </section>
    );
  }

  return (
    <>
      {groups.map(({ category, products, total }) => (
        <section key={category.id} aria-labelledby={`category-${category.id}`} className="py-8 sm:py-10 border-t border-border [content-visibility:auto] [contain-intrinsic-size:auto_640px]">
          <div className="container mx-auto px-4">
            <div className="flex items-start justify-between gap-3 mb-6">
              <div className="min-w-0">
                <h2 id={`category-${category.id}`} className="text-xl sm:text-2xl font-bold break-words">{category.name_en}</h2>
                <p className="text-sm text-muted-foreground mt-1">{total} {total === 1 ? 'product' : 'products'}</p>
                <div className="h-[3px] w-12 bg-primary mt-2 rounded-full" />
              </div>
              <Button asChild variant="outline" size="sm" className="shrink-0">
                <Link to={`/shop?category=${encodeURIComponent(category.slug)}`} aria-label={`View all ${category.name_en} products`}>
                  View All <ArrowRight />
                </Link>
              </Button>
            </div>
            <ProductGrid products={products} isLoading={false} className="lg:grid-cols-5" />
          </div>
        </section>
      ))}
    </>
  );
};

export default CategoryProducts;