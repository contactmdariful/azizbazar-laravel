import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface AnnouncementBarConfig {
  text: string;
  is_active: boolean;
  icon: string;
  scroll_speed?: number;
}

export const useAnnouncementBar = () => {
  return useQuery({
    queryKey: ['announcement-bar'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'announcement_bar')
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return {
          text: '🚚 Free delivery on orders over ৳500',
          is_active: true,
          icon: 'truck',
          scroll_speed: 8,
        } as AnnouncementBarConfig;
      }

      return data.value as unknown as AnnouncementBarConfig;
    },
  });
};

export const useUpdateAnnouncementBar = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (config: AnnouncementBarConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'announcement_bar')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as any })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert([{ key: 'announcement_bar', value: config as any }]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcement-bar'] });
    },
  });
};
