import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { MetaTrackingPublicConfig } from '@/lib/metaPixel';

/**
 * Fetches public Meta tracking config from site_settings.
 * NEVER returns the access token — that stays server-side only.
 */
/** Additional Pixels that run in the browser too (digits only, never the main one, at most 5). */
export function extraBrowserPixels(list: unknown, main: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const ids = list.filter((p) => p && typeof p === 'object' && (p as any).browser !== false).map((p) => String((p as any).id ?? ''))
    .filter((id) => /^\d{5,30}$/.test(id) && id !== String(main ?? ''));
  return [...new Set(ids)].slice(0, 5);
}

export const useMetaTrackingConfig = () => {
  return useQuery<MetaTrackingPublicConfig | null>({
    queryKey: ['meta-tracking-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'meta_tracking_config')
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      const raw = data.value as Record<string, any>;

      return {
        pixel_id: raw.pixel_id || '',
        browser_pixel_enabled: raw.browser_pixel_enabled ?? false,
        server_capi_enabled: raw.server_capi_enabled ?? false,
        debug_enabled: raw.debug_enabled ?? false,
        test_event_code: raw.test_event_code || '',
        site_url: raw.site_url || '',
        extra_pixel_ids: extraBrowserPixels(raw.extra_pixels, raw.pixel_id),
      };
    },
    staleTime: 5 * 60 * 1000, // cache 5 min
  });
};
