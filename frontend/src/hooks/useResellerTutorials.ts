import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface ResellerTutorial {
  id: string;
  title: string;
  youtube_video_id: string;
  sort_order: number;
  is_published: boolean;
  created_at: string;
}

export function useResellerTutorials(admin = false) {
  return useQuery({
    queryKey: ['reseller-tutorials', admin ? 'admin' : 'published'],
    queryFn: async (): Promise<ResellerTutorial[]> => {
      const result: ResellerTutorial[] = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        let query = supabase.from('reseller_tutorials')
          .select('id, title, youtube_video_id, sort_order, is_published, created_at')
          .order('sort_order').order('created_at').order('id');
        if (!admin) query = query.eq('is_published', true);
        const { data, error } = await query.range(offset, offset + pageSize - 1);
        if (error) throw error;
        result.push(...(data || []));
        if (!data || data.length < pageSize) return result;
      }
    },
  });
}