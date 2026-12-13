import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { FileText, ShoppingCart, Scale, AlertTriangle } from 'lucide-react';
import DOMPurify from 'dompurify';

const highlights = [
  {
    icon: FileText,
    title: 'Terms of Use',
    description: 'By using our website, you agree to comply with these terms and conditions.',
  },
  {
    icon: ShoppingCart,
    title: 'Order Policy',
    description: 'Orders are confirmed upon placement. Prices may change without notice.',
  },
  {
    icon: Scale,
    title: 'Legal Rights',
    description: 'All content and trademarks on this site are our intellectual property.',
  },
  {
    icon: AlertTriangle,
    title: 'Liability',
    description: 'We are not liable for damages arising from the use of our products.',
  },
];

const TermsConditions = () => {
  const { data: page, isLoading } = useStaticPage('terms-conditions');
  const { data: siteInfo } = useSiteInfo();

  const siteName = siteInfo?.name_en || 'Aziz Bazar';
  const title = page?.title_en || 'Terms & Conditions';
  const content = page?.content_en ? DOMPurify.sanitize(page.content_en) : '';

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8 space-y-6">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-40" />)}
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <SEOHead
        title={`${page?.meta_title_en || title} - ${siteName}`}
        description={page?.meta_description_en || `Terms and conditions for ${siteName}`}
        canonicalPath="/page/terms-conditions"
      />

      <section className="bg-gradient-to-br from-primary/10 via-primary/5 to-background py-12 md:py-20">
        <div className="container mx-auto px-4 text-center max-w-3xl">
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-4">{title}</h1>
          <p className="text-muted-foreground text-base md:text-lg">
            Please read these terms carefully before using our services
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 py-8 md:py-12 space-y-12 max-w-5xl">
        {content && (
          <Card className="overflow-hidden">
            <CardContent className="p-6 md:p-10">
              <div className="prose prose-lg dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: content }} />
            </CardContent>
          </Card>
        )}

        <section>
          <h2 className="text-2xl md:text-3xl font-bold text-center mb-8 text-foreground">Key Points</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {highlights.map((item) => (
              <Card key={item.title} className="text-center hover:shadow-lg transition-shadow">
                <CardContent className="p-6 flex flex-col items-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                    <item.icon className="w-7 h-7 text-primary" />
                  </div>
                  <h3 className="font-semibold text-foreground text-lg">{item.title}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </Layout>
  );
};

export default TermsConditions;
