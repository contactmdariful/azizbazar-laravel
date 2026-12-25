import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Loader2 } from 'lucide-react';
import { LandingPageRenderer, OrderFormBlock, GlobalStickyBar, FloatingContactButtons } from '@/components/landing-pages/LandingPageRenderer';
import { CustomHtmlPage } from '@/components/landing-pages/CustomHtmlPage';
import SectionPageRenderer from '@/components/landing-pages/SectionPageRenderer';
import { isSectionContent } from '@/components/landing-pages/sectionModel';

type LpBootstrap = {
  slug: string;
  page: { id: string; title: string; slug: string; tree: any[]; combo_price: number | null; theme?: any; mode?: 'builder' | 'html'; custom_html?: string | null; custom_css?: string | null };
  products: any[];
  global?: any;
};

/**
 * Phase 4 (spec-driven completion): consume `window.__LP_BOOTSTRAP__`, embedded by
 * LandingPageSeoController for the FIRST real page load of a session, instead of re-fetching data
 * the server already sent. Read-once-and-clear so a later SPA-internal navigation to a *different*
 * slug (no full reload) correctly falls through to a fresh API call rather than reusing stale data.
 */
function takeBootstrap(slug: string | undefined): LpBootstrap | null {
  const w = window as any;
  const b = w.__LP_BOOTSTRAP__ as LpBootstrap | undefined;
  if (!b) return null;
  // Always clear it on read, matched or not -- a mismatched bootstrap (shouldn't normally happen,
  // since the server embeds the exact slug it just rendered, but is cheap to guard anyway) must
  // never linger on `window` to be wrongly picked up by some later, unrelated render.
  delete w.__LP_BOOTSTRAP__;
  if (!slug || b.slug !== slug) return null;
  try { sessionStorage.setItem(`lp_viewed:${slug}`, '1'); } catch { /* sessionStorage may be blocked */ }
  return b;
}

/** Once this session has already counted a view for `slug` (via the SSR bootstrap, or a prior
 *  client fetch below), any further fetch of the same slug asks the backend NOT to count again --
 *  satisfies the spec's "once per session" rule without a second server round-trip just to check. */
function alreadyCountedThisSession(slug: string): boolean {
  try { return sessionStorage.getItem(`lp_viewed:${slug}`) === '1'; } catch { return false; }
}
function markCountedThisSession(slug: string): void {
  try { sessionStorage.setItem(`lp_viewed:${slug}`, '1'); } catch { /* ignore */ }
}

const LandingPagePublic = () => {
  const { slug } = useParams();
  // Lazy useState initializer: guaranteed by React to run exactly once per mount (unlike
  // useMemo, which is only a perf hint and may be discarded/re-run) -- correct for a function with
  // the side effect of deleting window.__LP_BOOTSTRAP__. If the route component is reused for a
  // different slug without unmounting (SPA-internal nav between two /lp/:slug pages), the
  // `bootstrapMatches` check below makes sure the first slug's leftover bootstrap is never applied
  // to the second slug's query.
  const [bootstrap] = useState<LpBootstrap | null>(() => (slug ? takeBootstrap(slug) : null));
  const bootstrapMatches = !!bootstrap && bootstrap.slug === slug;
  const { data, isLoading, error } = useQuery({
    queryKey: ['landing-page-public', slug],
    enabled: !!slug && !bootstrapMatches,
    initialData: bootstrapMatches ? bootstrap : undefined,
    queryFn: async () => {
      const ab = new URLSearchParams(window.location.search).get('ab') || undefined;
      const countView = !alreadyCountedThisSession(slug!);
      const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action: 'public_get', slug, ab, count_view: countView } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (countView) markCountedThisSession(slug!);
      return data as LpBootstrap;
    },
  });

  useEffect(() => { if (data?.page?.title) document.title = data.page.title; }, [data?.page?.title]);

  if (isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="flex min-h-screen items-center justify-center text-center p-6"><p className="text-muted-foreground">এই পেজটি খুঁজে পাওয়া যায়নি।</p></div>;

  if (data.page.mode === 'html') {
    return (
      <CustomHtmlPage
        html={data.page.custom_html || ''}
        css={data.page.custom_css}
        slug={data.page.slug}
        products={data.products}
        comboPrice={data.page.combo_price}
        autoPixelEvents={data.global?.auto_pixel_events}
      />
    );
  }

  if (data.page.mode === 'builder2' && isSectionContent(data.page.tree)) {
    const sum = (data.products || []).reduce((a: number, p: any) => a + (p.effective_price ?? p.price) * p.quantity, 0);
    const price = data.page.combo_price ?? ((data.products || []).length ? sum : null);
    return (
      <>
        <SectionPageRenderer
          content={data.page.tree}
          products={data.products}
          comboPrice={data.page.combo_price}
          checkout={() => (
            <OrderFormBlock slug={data.page.slug} products={data.products} comboPrice={data.page.combo_price} autoPixelEvents={data.global?.auto_pixel_events} />
          )}
        />
        {data.global?.sticky_bar_enabled && <GlobalStickyBar text={data.global.sticky_bar_text} price={price} />}
        {data.global && <FloatingContactButtons g={data.global} />}
      </>
    );
  }

  return <LandingPageRenderer tree={data.page.tree || []} products={data.products} comboPrice={data.page.combo_price} slug={data.page.slug} global={data.global} theme={data.page.theme || undefined} />;
};

export default LandingPagePublic;
