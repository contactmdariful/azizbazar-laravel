import { Link } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import { useSiteInfo } from '@/hooks/useSettings';
import { useAboutPageConfig, safeLink } from '@/hooks/useAboutPage';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import * as Icons from 'lucide-react';
import { ArrowRight, Target, Eye } from 'lucide-react';

const tones = ['bg-primary text-primary-foreground', 'bg-whatsapp text-whatsapp-foreground', 'bg-cart text-cart-foreground', 'bg-call text-call-foreground'];

const AboutUs = () => {
  const { data: cfg, isLoading } = useAboutPageConfig();
  const { data: siteInfo } = useSiteInfo();
  const siteName = siteInfo?.name_en || 'Aziz Bazar';

  if (isLoading || !cfg) {
    return <Layout><div className="container mx-auto px-4 py-8 space-y-6"><Skeleton className="h-56 w-full rounded-2xl" /><Skeleton className="h-64 w-full" /></div></Layout>;
  }

  const link = safeLink(cfg.cta_link);
  const external = link.startsWith('http');

  return (
    <Layout>
      <SEOHead title={`About Us - ${siteName}`} description={cfg.hero_subtitle || `Learn about ${siteName}`} canonicalPath="/about-us" />

      <section className="relative overflow-hidden bg-gradient-to-br from-primary/15 via-primary/5 to-background">
        <div className="container mx-auto px-4 py-14 md:py-20 grid gap-10 lg:grid-cols-2 items-center max-w-6xl">
          <div className={cfg.hero_image ? '' : 'lg:col-span-2 text-center max-w-3xl mx-auto'}>
            <span className="inline-block rounded-full bg-primary/10 text-primary text-xs font-semibold px-3 py-1 mb-4">About us</span>
            <h1 className="text-3xl md:text-5xl font-bold text-foreground mb-4 leading-tight">{cfg.hero_title}</h1>
            <p className="text-muted-foreground md:text-lg">{cfg.hero_subtitle}</p>
          </div>
          {cfg.hero_image && (
            <img src={cfg.hero_image} alt={cfg.hero_title} className="w-full aspect-[4/3] object-cover rounded-2xl shadow-lg" />
          )}
        </div>
      </section>

      <div className="container mx-auto px-4 py-10 md:py-14 max-w-6xl space-y-12">
        {cfg.show_stats && cfg.stats.length > 0 && (
          <div className="flex flex-wrap justify-center gap-4 -mt-16 [&>*]:flex-1 [&>*]:min-w-[140px] [&>*]:max-w-[260px] md:-mt-20 relative">
            {cfg.stats.map((s, i) => (
              <Card key={i} className="shadow-md"><CardContent className="p-5 text-center">
                <p className="text-2xl md:text-3xl font-bold text-primary">{s.value}</p>
                <p className="text-sm text-muted-foreground mt-1">{s.label}</p>
              </CardContent></Card>
            ))}
          </div>
        )}

        {cfg.story_text && (
          <section className="max-w-3xl mx-auto text-center space-y-4">
            <h2 className="text-2xl md:text-3xl font-bold text-foreground">{cfg.story_title}</h2>
            <p className="text-muted-foreground leading-relaxed whitespace-pre-line">{cfg.story_text}</p>
          </section>
        )}

        {(cfg.mission || cfg.vision) && (
          <div className="grid md:grid-cols-2 gap-5">
            {[{ t: 'Our Mission', v: cfg.mission, I: Target, tone: tones[0] }, { t: 'Our Vision', v: cfg.vision, I: Eye, tone: tones[1] }].filter((x) => x.v).map((x) => (
              <Card key={x.t}><CardContent className="p-6 flex gap-4">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${x.tone}`}><x.I className="w-6 h-6" /></div>
                <div><h3 className="font-semibold text-lg text-foreground mb-1">{x.t}</h3><p className="text-muted-foreground text-sm leading-relaxed whitespace-pre-line">{x.v}</p></div>
              </CardContent></Card>
            ))}
          </div>
        )}

        {cfg.show_features && cfg.features.length > 0 && (
          <section className="space-y-6">
            <h2 className="text-2xl md:text-3xl font-bold text-foreground text-center">Why choose us</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {cfg.features.map((f, i) => {
                const I = (Icons[f.icon] as Icons.LucideIcon) || Icons.Star;
                return (
                  <Card key={i} className="transition-shadow hover:shadow-lg"><CardContent className="p-6 text-center space-y-3">
                    <div className={`w-12 h-12 mx-auto rounded-full flex items-center justify-center ${tones[i % tones.length]}`}><I className="w-6 h-6" /></div>
                    <h3 className="font-semibold text-foreground">{f.title}</h3>
                    <p className="text-sm text-muted-foreground">{f.description}</p>
                  </CardContent></Card>
                );
              })}
            </div>
          </section>
        )}

        {cfg.show_cta && (
          <section className="rounded-2xl bg-primary text-primary-foreground p-8 md:p-12 text-center space-y-4">
            <h2 className="text-2xl md:text-3xl font-bold">{cfg.cta_title}</h2>
            <p className="opacity-90 max-w-xl mx-auto">{cfg.cta_text}</p>
            {cfg.cta_button && (
              <Button size="lg" variant="secondary" asChild>
                {external ? <a href={link} target="_blank" rel="noopener noreferrer">{cfg.cta_button}<ArrowRight /></a> : <Link to={link}>{cfg.cta_button}<ArrowRight /></Link>}
              </Button>
            )}
          </section>
        )}
      </div>
    </Layout>
  );
};

export default AboutUs;
