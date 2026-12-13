import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

export const ABOUT_ICONS = ['ShieldCheck', 'Truck', 'Headphones', 'CreditCard', 'Heart', 'Star', 'Award', 'Users', 'Package', 'ThumbsUp'] as const;
export type AboutIcon = typeof ABOUT_ICONS[number];

export interface AboutPageConfig {
  hero_title: string;
  hero_subtitle: string;
  hero_image: string;
  story_title: string;
  story_text: string;
  mission: string;
  vision: string;
  show_stats: boolean;
  stats: { value: string; label: string }[];
  show_features: boolean;
  features: { icon: AboutIcon; title: string; description: string }[];
  show_cta: boolean;
  cta_title: string;
  cta_text: string;
  cta_button: string;
  cta_link: string;
}

export const DEFAULT_ABOUT_PAGE: AboutPageConfig = {
  hero_title: 'About Aziz Bazar',
  hero_subtitle: 'Quality products, fair prices and friendly service — delivered across Bangladesh.',
  hero_image: '',
  story_title: 'Our Story',
  story_text: 'Aziz Bazar started with a simple idea: make useful, quality products easy to buy for every home in Bangladesh. Today we serve customers all over the country and work with resellers who grow their own business with us.',
  mission: 'Deliver trusted products at honest prices with fast, reliable service.',
  vision: 'To become the most trusted online bazar for every family in Bangladesh.',
  show_stats: true,
  stats: [
    { value: '10,000+', label: 'Happy customers' },
    { value: '500+', label: 'Products' },
    { value: '64', label: 'Districts delivered' },
  ],
  show_features: true,
  features: [
    { icon: 'ShieldCheck', title: 'Trusted Quality', description: 'Every product is checked before it reaches you.' },
    { icon: 'Truck', title: 'Fast Delivery', description: 'Quick and reliable delivery across Bangladesh.' },
    { icon: 'Headphones', title: 'Friendly Support', description: 'Our team is ready to help whenever you need.' },
    { icon: 'CreditCard', title: 'Easy Payment', description: 'Cash on delivery, bKash, Nagad and more.' },
  ],
  show_cta: true,
  cta_title: 'Ready to shop?',
  cta_text: 'Browse our full collection and get it delivered to your door.',
  cta_button: 'Shop Now',
  cta_link: '/shop',
};

const KEY = 'about_page';

export const useAboutPageConfig = () =>
  useQuery({
    queryKey: ['about-page-config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('site_settings').select('value').eq('key', KEY).maybeSingle();
      if (error) throw error;
      return { ...DEFAULT_ABOUT_PAGE, ...((data?.value as unknown as Partial<AboutPageConfig>) || {}) };
    },
  });

export const useSaveAboutPageConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cfg: AboutPageConfig) => {
      const { data: existing } = await supabase.from('site_settings').select('id').eq('key', KEY).maybeSingle();
      const value = cfg as unknown as Json;
      const { error } = existing
        ? await supabase.from('site_settings').update({ value, updated_at: new Date().toISOString() }).eq('key', KEY)
        : await supabase.from('site_settings').insert({ key: KEY, value });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['about-page-config'] }),
  });
};

/** Internal paths or https links only. */
export const safeLink = (l: string) => (/^\/(?!\/)/.test(l) || /^https:\/\//.test(l) ? l : '/shop');
