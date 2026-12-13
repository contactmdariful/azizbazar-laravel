import { lazy, Suspense } from 'react';
import Layout from '@/components/layout/Layout';
import HeroBanner from '@/components/home/HeroBanner';
import { useHomepageSections } from '@/hooks/useHomepageSections';
import { useSiteInfo } from '@/hooks/useSettings';
import SEOHead from '@/components/common/SEOHead';

const CategoryShowcase = lazy(() => import('@/components/home/CategoryShowcase'));
const FeaturedProducts = lazy(() => import('@/components/home/FeaturedProducts'));
const CategoryProducts = lazy(() => import('@/components/home/CategoryProducts'));

const Index = () => {
  const { data: sections } = useHomepageSections();
  const { data: siteInfo } = useSiteInfo();

  const siteName = siteInfo?.name_en || 'Aziz Bazar';

  const isSectionVisible = (key: string) => {
    const section = sections?.find(s => s.section_key === key);
    return section?.is_visible !== false;
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: siteName,
      url: window.location.origin,
      ...(siteInfo?.logo_url && { logo: siteInfo.logo_url }),
      ...(siteInfo?.email && { email: siteInfo.email }),
      ...(siteInfo?.phone && { telephone: siteInfo.phone }),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: siteName,
      url: window.location.origin,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${window.location.origin}/shop?search={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];

  return (
    <Layout>
      <SEOHead
        title={`${siteName} - Online Shopping`}
        description={`${siteName} - Shop the best products at the best prices. Quality guaranteed.`}
        canonicalPath="/"
        jsonLd={jsonLd}
      />

      {/* Hero section: Mega Menu sidebar + Banner */}
      {isSectionVisible('hero_banner') && (
        <section className="container mx-auto px-4 py-4">
          <HeroBanner />
        </section>
      )}

        <Suspense fallback={null}>
          {isSectionVisible('category_showcase') && <CategoryShowcase />}
          {isSectionVisible('featured_products') && <FeaturedProducts />}
           <CategoryProducts />
        </Suspense>
    </Layout>
  );
};

export default Index;
