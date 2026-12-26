import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/** All public site_settings rows as one map (key → value), shared by every reader. */
export type SiteSettingsMap = Record<string, unknown>;
const KEY = ['site-settings-all'] as const;

async function fetchAllSiteSettings(): Promise<SiteSettingsMap> {
  const { data, error } = await supabase.from('site_settings').select('key, value');
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
}

/** One key with a fallback (and an optional parser) when the row is missing. */
export function useSiteSetting<T>(key: string, fallback: T, transform?: (raw: unknown) => T) {
  return useQuery<SiteSettingsMap, Error, T>({
    queryKey: KEY,
    queryFn: fetchAllSiteSettings,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    select: (map) => {
      const raw = map[key];
      if (raw == null) return fallback;
      return transform ? transform(raw) : (raw as T);
    },
  });
}

export function useInvalidateSiteSettings() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: KEY }), [qc]);
}

export const SITE_SETTINGS_QUERY_KEY = KEY;
