import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Lock, Eye, Shield, Cookie } from 'lucide-react';
import DOMPurify from 'dompurify';
import { AD_NOTICE, NOTICE_VERSION, openCookieSettings } from '@/lib/adConsent';
import { Button } from '@/components/ui/button';

const highlights = [
  {
    icon: Lock,
    title: 'Data Security',
    description: 'Your personal data is encrypted and stored securely on our servers.',
  },
  {
    icon: Eye,
    title: 'Data Collection',
    description: 'We process order details and, with the applicable permission, advertising activity.',
  },
  {
    icon: Shield,
    title: 'Advertising Data Sharing',
    description: 'Meta receives permitted advertising activity; customer matching requires your separate acceptance.',
  },
  {
    icon: Cookie,
    title: 'Cookie Policy',
    description: 'Advertising cookies are optional where consent is required. You can change your choice in Cookie settings.',
  },
];

const PrivacyPolicy = () => {
  const { data: page, isLoading } = useStaticPage('privacy-policy');
  const { data: siteInfo } = useSiteInfo();

  const siteName = siteInfo?.name_en || 'Aziz Bazar';
  const title = page?.title_en || 'Privacy Policy';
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
        description={page?.meta_description_en || `Privacy policy for ${siteName}`}
        canonicalPath="/page/privacy-policy"
      />

      <section className="bg-gradient-to-br from-primary/10 via-primary/5 to-background py-12 md:py-20">
        <div className="container mx-auto px-4 text-center max-w-3xl">
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-4">{title}</h1>
          <p className="text-muted-foreground text-base md:text-lg">
            Your privacy is important to us
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 py-8 md:py-12 space-y-12 max-w-5xl">
        <section className="space-y-3" aria-label="Meta advertising privacy">
          <h2 className="text-2xl font-semibold">Meta advertising and your choices</h2>
          <p>{AD_NOTICE}</p>
          <p className="text-sm text-muted-foreground">We retain a visitor reference, timestamp, region, notice version and each choice, including withdrawals, to document permission. Customer matching values are not saved in your browser. Hashing is not anonymization. These choices cover website orders, not separate CRM or phone-call leads; those require their own recorded permission before sharing. Notice version: {NOTICE_VERSION}.</p>
          <Button variant="outline" onClick={openCookieSettings}>Cookie settings</Button>
        </section>
        {content && (
          <Card className="overflow-hidden">
            <CardContent className="p-6 md:p-10">
              <div className="prose prose-lg dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: content }} />
            </CardContent>
          </Card>
        )}

        <section>
          <h2 className="text-2xl md:text-3xl font-bold text-center mb-8 text-foreground">Privacy Highlights</h2>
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

export default PrivacyPolicy;
