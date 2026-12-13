import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Json } from '@/integrations/supabase/types';

export interface HomepageSection {
  id: string;
  section_key: string;
  title_en: string | null;
  subtitle_en: string | null;
  is_visible: boolean;
  sort_order: number;
  settings: Json;
}

export const useHomepageSections = () => {
  return useQuery({
    queryKey: ['homepage-sections'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('homepage_sections')
        .select('*')
        .order('sort_order', { ascending: true });
      
      if (error) throw error;
      return data as HomepageSection[];
    },
  });
};

export const useUpdateHomepageSection = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<HomepageSection> }) => {
      const { error } = await supabase
        .from('homepage_sections')
        .update(updates)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['homepage-sections'] });
    },
  });
};

export const useReorderHomepageSections = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (sections: { id: string; sort_order: number }[]) => {
      // Update each section's sort_order
      const updates = sections.map(({ id, sort_order }) => 
        supabase
          .from('homepage_sections')
          .update({ sort_order })
          .eq('id', id)
      );
      
      const results = await Promise.all(updates);
      const error = results.find(r => r.error)?.error;
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['homepage-sections'] });
    },
  });
};
