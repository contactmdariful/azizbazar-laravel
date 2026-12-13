import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface StaticPage {
  id: string;
  slug: string;
  title_en: string;
  content_en: string | null;
  meta_title_en: string | null;
  meta_description_en: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export const useStaticPages = () => {
  return useQuery({
    queryKey: ['static-pages'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('static_pages')
        .select('*')
        .order('title_en', { ascending: true });
      
      if (error) throw error;
      return data as StaticPage[];
    },
  });
};

export const useStaticPage = (slug: string) => {
  return useQuery({
    queryKey: ['static-page', slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('static_pages')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();
      
      if (error) throw error;
      return data as StaticPage | null;
    },
    enabled: !!slug,
  });
};

export const useCreateStaticPage = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ meta_title_en: _t, meta_description_en: _d, ...page }: Omit<StaticPage, 'id' | 'created_at' | 'updated_at'>) => {
      const { error } = await supabase
        .from('static_pages')
        .insert([page]);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['static-pages'] });
    },
  });
};

export const useUpdateStaticPage = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates: { meta_title_en: _t, meta_description_en: _d, ...updates } }: { id: string; updates: Partial<StaticPage> }) => {
      const { error } = await supabase
        .from('static_pages')
        .update(updates)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['static-pages'] });
    },
  });
};

export const useDeleteStaticPage = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('static_pages')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['static-pages'] });
    },
  });
};
