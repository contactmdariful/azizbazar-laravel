import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface ProductReview {
  id: string;
  product_id: string;
  customer_name: string;
  customer_phone?: string | null;
  is_verified?: boolean;
  district?: string | null;
  image_url?: string | null;
  rating: number;
  review_text: string | null;
  is_approved: boolean;
  created_at: string;
  updated_at: string;
}

export interface ReviewSubmission {
  product_id: string;
  customer_name: string;
  customer_phone?: string;
  rating: number;
  review_text?: string;
}

export const useProductReviews = (productId: string) => {
  return useQuery({
    queryKey: ['product-reviews', productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('*')
        .eq('product_id', productId)
        .eq('is_approved', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data as ProductReview[];
    },
    enabled: !!productId,
  });
};

export const useSubmitReview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (review: ReviewSubmission) => {
      const { data, error } = await supabase
        .from('product_reviews')
        .insert([review])
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['product-reviews', variables.product_id] });
    },
  });
};

export const useReviewStats = (productId: string) => {
  return useQuery({
    queryKey: ['review-stats', productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('rating')
        .eq('product_id', productId)
        .eq('is_approved', true);

      if (error) throw error;

      if (!data || data.length === 0) {
        return { averageRating: 0, totalReviews: 0, ratingDistribution: {} };
      }

      const totalReviews = data.length;
      const sumRatings = data.reduce((sum, r) => sum + r.rating, 0);
      const averageRating = sumRatings / totalReviews;

      const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      data.forEach(r => {
        ratingDistribution[r.rating]++;
      });

      return { averageRating, totalReviews, ratingDistribution };
    },
    enabled: !!productId,
  });
};
