import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Loader2 } from 'lucide-react';
import { LandingPageRenderer } from '@/components/landing-pages/LandingPageRenderer';

const LandingPagePublic = () => {
  const { slug } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['landing-page-public', slug],
    enabled: !!slug,
    queryFn: async () => {
      const ab = new URLSearchParams(window.location.search).get('ab') || undefined;
      const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action: 'public_get', slug, ab } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data as { page: { id: string; title: string; slug: string; tree: any[]; combo_price: number | null; theme?: any }; products: any[]; global?: any };
    },
  });

  useEffect(() => { if (data?.page?.title) document.title = data.page.title; }, [data?.page?.title]);

  if (isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="flex min-h-screen items-center justify-center text-center p-6"><p className="text-muted-foreground">এই পেজটি খুঁজে পাওয়া যায়নি।</p></div>;

  return <LandingPageRenderer tree={data.page.tree || []} products={data.products} comboPrice={data.page.combo_price} slug={data.page.slug} global={data.global} theme={data.page.theme || undefined} />;
};

export default LandingPagePublic;
