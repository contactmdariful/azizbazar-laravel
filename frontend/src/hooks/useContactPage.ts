import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

export interface BusinessHour { day: string; time: string }

export interface ContactPageConfig {
  hero_title: string;
  hero_subtitle: string;
  form_title: string;
  success_message: string;
  show_form: boolean;
  show_hours: boolean;
  hours: BusinessHour[];
  map_embed_url: string;
}

export const DEFAULT_CONTACT_PAGE: ContactPageConfig = {
  hero_title: 'Get in Touch',
  hero_subtitle: "We'd love to hear from you. Reach out anytime!",
  form_title: 'Send us a Message',
  success_message: 'Thank you! We received your message and will get back to you soon.',
  show_form: true,
  show_hours: true,
  hours: [
    { day: 'Saturday - Thursday', time: '10:00 AM - 8:00 PM' },
    { day: 'Friday', time: 'Closed' },
  ],
  map_embed_url: '',
};

const KEY = 'contact_page';

export const useContactPageConfig = () =>
  useQuery({
    queryKey: ['contact-page-config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('site_settings').select('value').eq('key', KEY).maybeSingle();
      if (error) throw error;
      return { ...DEFAULT_CONTACT_PAGE, ...((data?.value as unknown as Partial<ContactPageConfig>) || {}) };
    },
  });

export const useSaveContactPageConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cfg: ContactPageConfig) => {
      const { data: existing } = await supabase.from('site_settings').select('id').eq('key', KEY).maybeSingle();
      const value = cfg as unknown as Json;
      const { error } = existing
        ? await supabase.from('site_settings').update({ value, updated_at: new Date().toISOString() }).eq('key', KEY)
        : await supabase.from('site_settings').insert({ key: KEY, value });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contact-page-config'] }),
  });
};

/** Only allow Google Maps embed URLs so admins can't inject arbitrary iframes. */
export const safeMapUrl = (raw: string) => {
  const src = raw.match(/src="([^"]+)"/)?.[1] || raw.trim();
  try {
    const u = new URL(src);
    if (u.protocol === 'https:' && /(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith('/maps')) return u.toString();
  } catch { /* invalid */ }
  return '';
};
