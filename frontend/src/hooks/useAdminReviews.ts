import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ProductReview } from './useProductReviews';

interface ReviewWithProduct extends ProductReview {
  products?: {
    name_en: string;
    slug: string;
  };
}

export const useAdminReviews = (filter: 'all' | 'pending' | 'approved' = 'all') => {
  return useQuery({
    queryKey: ['admin-reviews', filter],
    queryFn: async () => {
      let query = supabase
        .from('product_reviews')
        .select(`
          *,
          products (
            name_en,
            slug
          )
        `)
        .order('created_at', { ascending: false });

      if (filter === 'pending') {
        query = query.eq('is_approved', false);
      } else if (filter === 'approved') {
        query = query.eq('is_approved', true);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as ReviewWithProduct[];
    },
  });
};

export const useApproveReview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ reviewId, approve }: { reviewId: string; approve: boolean }) => {
      const { error } = await supabase
        .from('product_reviews')
        .update({ is_approved: approve })
        .eq('id', reviewId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    },
  });
};

export const useDeleteReview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (reviewId: string) => {
      const { error } = await supabase
        .from('product_reviews')
        .delete()
        .eq('id', reviewId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    },
  });
};

export const useReviewsStats = () => {
  return useQuery({
    queryKey: ['admin-reviews-stats'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('is_approved');

      if (error) throw error;

      const total = data.length;
      const approved = data.filter(r => r.is_approved).length;
      const pending = total - approved;

      return { total, approved, pending };
    },
  });
};
