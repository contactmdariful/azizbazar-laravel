import { useState, useEffect, useMemo } from 'react';
import { trackAd } from '@/lib/trackingHub';
import { useSearchParams } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import ProductGrid from '@/components/product/ProductGrid';
import { useLanguage } from '@/contexts/LanguageContext';
import { trackMetaEvent } from '@/lib/metaPixel';
import { useProducts } from '@/hooks/useProducts';
import { useCategoriesByType } from '@/hooks/useCategories';
import { getCategoryBranchIds } from '@/lib/category-products';
import { useActiveBrands } from '@/hooks/useBrands';
import SEOHead from '@/components/common/SEOHead';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { X, Filter, SlidersHorizontal, Check, ArrowUpDown } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetFooter,
  SheetClose,
} from '@/components/ui/sheet';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';

type SortOption = 'newest' | 'price_low' | 'price_high' | 'name_asc';

const Shop = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string[]>>({
    product_type: [],
  });
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 5000]);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const { t } = useLanguage();
  const { data: categoriesGrouped } = useCategoriesByType();
  const { data: activeBrands } = useActiveBrands();
  const { data: products, isLoading } = useProducts();
  const categoryBranches = useMemo(() => {
    const categories = Object.values(categoriesGrouped ?? {}).flat();
    return new Map(categories.map(category => [category.slug, getCategoryBranchIds(categories, category.id)]));
  }, [categoriesGrouped]);

  const searchQuery = searchParams.get('search') || '';
  const categorySlug = searchParams.get('category') || '';

  // Fire Search event when search query changes
  useEffect(() => {
    if (searchQuery) {
      trackMetaEvent('Search', { search_string: searchQuery });
      trackAd('search', { search_string: searchQuery });
    }
  }, [searchQuery]);

  // Calculate min/max prices from products
  const priceStats = useMemo(() => {
    if (!products || products.length === 0) return { min: 0, max: 5000 };
    const prices = products.map(p => p.price);
    return {
      min: Math.floor(Math.min(...prices)),
      max: Math.ceil(Math.max(...prices)),
    };
  }, [products]);

  // Initialize price range when products load
  useEffect(() => {
    if (priceStats.max > 0) {
      setPriceRange([priceStats.min, priceStats.max]);
    }
  }, [priceStats]);

  useEffect(() => {
    if (categorySlug) {
      if (categoriesGrouped) {
        for (const [type, categories] of Object.entries(categoriesGrouped)) {
          const found = categories.find(c => c.slug === categorySlug);
          if (found) {
             setSelectedFilters({
              [type]: [categorySlug],
             });
            break;
          }
        }
      }
    }
  }, [categorySlug, categoriesGrouped]);

  const toggleFilter = (type: string, slug: string) => {
    setSelectedFilters(prev => {
      const current = prev[type] || [];
      const updated = current.includes(slug)
        ? current.filter(s => s !== slug)
        : [...current, slug];
      return { ...prev, [type]: updated };
    });
  };

  const clearFilters = () => {
    setSelectedFilters({
      product_type: [],
    });
    setSelectedBrands([]);
    setPriceRange([priceStats.min, priceStats.max]);
    setSortBy('newest');
    setSearchParams({});
  };

  const isPriceFiltered = priceRange[0] > priceStats.min || priceRange[1] < priceStats.max;

  const activeFilterCount = Object.values(selectedFilters).reduce(
    (sum, arr) => sum + arr.length,
    0
  ) + (isPriceFiltered ? 1 : 0) + selectedBrands.length;
  
  const hasActiveFilters = activeFilterCount > 0;

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    if (!products) return [];
    
    let result = products.filter(product => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesSearch = product.name_en.toLowerCase().includes(query);
        if (!matchesSearch) return false;
      }

      // Price filter
      if (product.price < priceRange[0] || product.price > priceRange[1]) {
        return false;
      }

      // Category filters
      for (const [type, slugs] of Object.entries(selectedFilters)) {
        if (slugs.length > 0) {
          const hasCategory = product.categories.some(c =>
            slugs.some(slug => categoryBranches.get(slug)?.has(c.id) ?? (c.type === type && c.slug === slug))
          );
          if (!hasCategory) return false;
        }
      }

      // Brand filter
      if (selectedBrands.length > 0) {
        if (!product.brand_id || !selectedBrands.includes(product.brand_id)) {
          return false;
        }
      }

      return true;
    });

    // Sorting
    switch (sortBy) {
      case 'price_low':
        result = [...result].sort((a, b) => a.price - b.price);
        break;
      case 'price_high':
        result = [...result].sort((a, b) => b.price - a.price);
        break;
      case 'name_asc':
        result = [...result].sort((a, b) => a.name_en.localeCompare(b.name_en));
        break;
      case 'newest':
      default:
        result = [...result].sort((a, b) => 
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        break;
    }

    return result;
  }, [products, searchQuery, priceRange, selectedFilters, selectedBrands, sortBy, categoryBranches]);

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'newest', label: 'Newest First' },
    { value: 'price_low', label: 'Price: Low to High' },
    { value: 'price_high', label: 'Price: High to Low' },
    { value: 'name_asc', label: 'Name: A to Z' },
  ];

  const filterTypeLabels: Record<string, string> = {
    product_type: 'Product Type',
  };

  // Price Range Filter Component
  const PriceRangeFilter = ({ className = '' }: { className?: string }) => (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Price Range</span>
        {isPriceFiltered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPriceRange([priceStats.min, priceStats.max])}
            className="h-6 text-xs text-muted-foreground"
          >
            Reset
          </Button>
        )}
      </div>
      <Slider
        value={priceRange}
        onValueChange={(value) => setPriceRange(value as [number, number])}
        min={priceStats.min}
        max={priceStats.max}
        step={50}
        className="w-full"
      />
      <div className="flex items-center justify-between text-sm">
        <span className="px-2 py-1 bg-muted rounded-md font-medium">
          ৳{priceRange[0]}
        </span>
        <span className="text-muted-foreground">—</span>
        <span className="px-2 py-1 bg-muted rounded-md font-medium">
          ৳{priceRange[1]}
        </span>
      </div>
    </div>
  );

  // Desktop filter section with checkboxes
  const FilterSectionDesktop = ({ type }: { type: string }) => {
    const categories = categoriesGrouped?.[type as keyof typeof categoriesGrouped] || [];
    const label = filterTypeLabels[type];
    const selectedCount = selectedFilters[type]?.length || 0;
    
    return (
      <AccordionItem value={type} className="border-b-0">
        <AccordionTrigger className="py-3 text-sm font-medium hover:no-underline">
          <span className="flex items-center gap-2">
            {label}
            {selectedCount > 0 && (
              <Badge variant="secondary" className="h-5 min-w-5 text-xs px-1.5">
                {selectedCount}
              </Badge>
            )}
          </span>
        </AccordionTrigger>
        <AccordionContent className="pb-3">
          <div className="space-y-2">
            {categories.map(category => {
              const isSelected = selectedFilters[type]?.includes(category.slug);
              return (
                <label
                  key={category.id}
                  className="flex items-center gap-2 cursor-pointer py-1 px-1 rounded hover:bg-muted/50 transition-colors"
                >
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => toggleFilter(type, category.slug)}
                  />
                  <span className="text-sm">{category.name_en}</span>
                </label>
              );
            })}
          </div>
        </AccordionContent>
      </AccordionItem>
    );
  };

  // Mobile filter section with chips
  const FilterSectionMobile = ({ type }: { type: string }) => {
    const categories = categoriesGrouped?.[type as keyof typeof categoriesGrouped] || [];
    const label = filterTypeLabels[type];
    const selectedCount = selectedFilters[type]?.length || 0;
    
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-medium text-sm text-foreground flex items-center gap-2">
            {label}
            {selectedCount > 0 && (
              <Badge variant="secondary" className="h-5 min-w-5 text-xs px-1.5">
                {selectedCount}
              </Badge>
            )}
          </h4>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map(category => {
            const isSelected = selectedFilters[type]?.includes(category.slug);
            return (
              <button
                key={category.id}
                onClick={() => toggleFilter(type, category.slug)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                  isSelected 
                    ? 'bg-primary text-primary-foreground shadow-sm' 
                    : 'bg-muted hover:bg-muted/80 text-foreground'
                }`}
              >
                {isSelected && <Check className="inline h-3 w-3 mr-1" />}
                {category.name_en}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // Active filter tags
  const ActiveFilterTags = () => {
    if (!hasActiveFilters) return null;
    
    const allActiveFilters: { type: string; slug: string; name: string }[] = [];
    
    for (const [type, slugs] of Object.entries(selectedFilters)) {
      const categories = categoriesGrouped?.[type as keyof typeof categoriesGrouped] || [];
      for (const slug of slugs) {
        const category = categories.find(c => c.slug === slug);
        if (category) {
          allActiveFilters.push({
            type,
            slug,
            name: category.name_en,
          });
        }
      }
    }

    return (
      <div className="flex flex-wrap gap-2 mb-4">
        {allActiveFilters.map(({ type, slug, name }) => (
          <Badge
            key={`${type}-${slug}`}
            variant="secondary"
            className="pl-2 pr-1 py-1 gap-1"
          >
            <span className="text-xs">{name}</span>
            <button
              onClick={() => toggleFilter(type, slug)}
              className="ml-1 rounded-full hover:bg-muted p-0.5"
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        {isPriceFiltered && (
          <Badge variant="secondary" className="pl-2 pr-1 py-1 gap-1">
            <span className="text-xs">৳{priceRange[0]} - ৳{priceRange[1]}</span>
            <button
              onClick={() => setPriceRange([priceStats.min, priceStats.max])}
              className="ml-1 rounded-full hover:bg-muted p-0.5"
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        )}
        {selectedBrands.map((brandId) => {
          const brand = activeBrands?.find(b => b.id === brandId);
          return brand ? (
            <Badge key={brandId} variant="secondary" className="pl-2 pr-1 py-1 gap-1">
              <span className="text-xs">{brand.name}</span>
              <button
                onClick={() => setSelectedBrands(prev => prev.filter(id => id !== brandId))}
                className="ml-1 rounded-full hover:bg-muted p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ) : null;
        })}
        <Button
          variant="ghost"
          size="sm"
          onClick={clearFilters}
          className="h-6 text-xs text-muted-foreground hover:text-foreground"
        >
          Clear all
        </Button>
      </div>
    );
  };

  const shopJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Shop - Aziz Bazar',
    url: `${typeof window !== 'undefined' ? window.location.origin : ''}/shop`,
    description: 'Browse the best products at Aziz Bazar. Quality guaranteed at the best prices.',
  };

  return (
    <Layout>
      <SEOHead
        title="Shop - Aziz Bazar | Online Shopping"
        description="Browse the best products at Aziz Bazar. Quality guaranteed at the best prices."
        canonicalPath="/shop"
        jsonLd={shopJsonLd}
      />
      <div className="container mx-auto px-4 py-6 sm:py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 sm:mb-6">
          <div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold">{t('nav.shop')}</h1>
            {filteredProducts && (
              <p className="text-sm text-muted-foreground mt-1">
                {filteredProducts.length} products
              </p>
            )}
          </div>
          
          <div className="flex items-center gap-2">
            {/* Sort Dropdown */}
            <Select value={sortBy} onValueChange={(value: SortOption) => setSortBy(value)}>
              <SelectTrigger className="w-[160px] sm:w-[180px] h-9 bg-background">
                <ArrowUpDown className="h-4 w-4 mr-2 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover border shadow-lg z-50">
                {sortOptions.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Mobile Filter Button */}
            <Sheet open={isFilterOpen} onOpenChange={setIsFilterOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="md:hidden h-9 gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  <span className="hidden xs:inline">Filter</span>
                  {activeFilterCount > 0 && (
                    <Badge variant="secondary" className="h-5 min-w-5 text-xs px-1.5 ml-1">
                      {activeFilterCount}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent 
                side="bottom" 
                className="h-[85vh] rounded-t-2xl p-0 flex flex-col bg-background"
              >
                <SheetHeader className="px-4 py-4 border-b bg-background sticky top-0 z-10">
                  <div className="flex items-center justify-between">
                    <SheetTitle className="text-lg font-semibold flex items-center gap-2">
                      <SlidersHorizontal className="h-5 w-5" />
                      Filter & Sort
                    </SheetTitle>
                    {hasActiveFilters && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={clearFilters}
                        className="text-destructive h-8"
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                </SheetHeader>
                
                <ScrollArea className="flex-1">
                  <div className="p-4 space-y-6">
                    {/* Price Range */}
                    <div className="p-4 bg-muted/30 rounded-xl">
                      <PriceRangeFilter />
                    </div>
                    
                    <Separator />
                    
                    <FilterSectionMobile type="product_type" />
                    {activeBrands && activeBrands.length > 0 && (
                      <>
                        <Separator />
                        <div className="space-y-3">
                          <h4 className="font-medium text-sm text-foreground flex items-center gap-2">
                            Brand
                            {selectedBrands.length > 0 && (
                              <Badge variant="secondary" className="h-5 min-w-5 text-xs px-1.5">
                                {selectedBrands.length}
                              </Badge>
                            )}
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {activeBrands.map(brand => {
                              const isSelected = selectedBrands.includes(brand.id);
                              return (
                                <button
                                  key={brand.id}
                                  onClick={() => setSelectedBrands(prev => isSelected ? prev.filter(id => id !== brand.id) : [...prev, brand.id])}
                                  className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                                    isSelected ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted hover:bg-muted/80 text-foreground'
                                  }`}
                                >
                                  {isSelected && <Check className="inline h-3 w-3 mr-1" />}
                                  {brand.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </ScrollArea>
                
                <SheetFooter className="px-4 py-4 border-t bg-background sticky bottom-0">
                  <SheetClose asChild>
                    <Button className="w-full" size="lg">
                      <Filter className="h-4 w-4 mr-2" />
                      View {filteredProducts?.length || 0} Products
                    </Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {searchQuery && (
          <p className="text-muted-foreground mb-4">
            Results for "{searchQuery}"
          </p>
        )}

        {/* Active Filter Tags - visible on both mobile and desktop */}
        <ActiveFilterTags />

        <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6 lg:gap-8">
          {/* Desktop Filters */}
          <aside className="hidden md:block">
            <div className="sticky top-20 space-y-2 p-4 bg-card rounded-xl border shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  Filters
                </h3>
                {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    className="text-xs text-muted-foreground h-7"
                  >
                    Clear
                  </Button>
                )}
              </div>
              <Separator className="mb-2" />
              
              {/* Price Range Filter */}
              <div className="pb-3">
                <PriceRangeFilter />
              </div>
              <Separator />
              
              <Accordion 
                type="multiple" 
                defaultValue={['product_type']}
                className="w-full"
              >
                <FilterSectionDesktop type="product_type" />
              </Accordion>
              
              {/* Brand Filter */}
              {activeBrands && activeBrands.length > 0 && (
                <>
                  <Separator className="my-2" />
                  <div className="space-y-2">
                    <span className="text-sm font-medium">Brand</span>
                    <div className="space-y-2">
                      {activeBrands.map(brand => {
                        const isSelected = selectedBrands.includes(brand.id);
                        return (
                          <label
                            key={brand.id}
                            className="flex items-center gap-2 cursor-pointer py-1 px-1 rounded hover:bg-muted/50 transition-colors"
                          >
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => setSelectedBrands(prev => isSelected ? prev.filter(id => id !== brand.id) : [...prev, brand.id])}
                            />
                            <span className="text-sm">{brand.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Products */}
          <div>
            <ProductGrid products={filteredProducts} isLoading={isLoading} />
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default Shop;
