import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface CourierStats {
  success: number;
  cancel: number;
  total: number;
  volume?: number;
  rate?: number;
  countsAvailable?: boolean;
}

export interface CustomerRating {
  success: boolean;
  rating: number;
  totalDeliveries: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  returnedDeliveries: number;
  message?: string;
  source?: 'courier' | 'internal' | 'new_customer';
  isFallback?: boolean;
  cached?: boolean;
  /** Last verified rating served because the rating provider refused the new check. */
  stale?: boolean;
  checkedAt?: string;
  providerStatus?: 'limit_reached' | 'auth_failed' | 'disabled' | 'error';
  providerMessage?: string;
  /** Provider that actually produced this result ('internal' = our own orders). */
  provider?: 'steadfast' | 'bdcourier' | 'pathao' | 'internal';
  providerLabel?: string;
  fallbackUsed?: boolean;
  normalized?: {
    delivered_parcels: number | null; cancelled_parcels: number | null; returned_parcels: number | null; total_parcels: number | null;
    success_rate: number | null; cancellation_rate: number | null; return_rate: number | null;
    risk_label: string | null; risk_score: number | null; volume_range: string | null;
    total_reports: number | null; doubtful_reports: boolean | null; fraud_categories: string[]; has_history: boolean;
  } | null;
  courierData?: {
    [name: string]: CourierStats | undefined;
    steadfast?: CourierStats;
    pathao?: CourierStats;
    redx?: CourierStats;
  };
}

export const useCustomerRating = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [rating, setRating] = useState<CustomerRating | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkCustomerRating = async (phone: string): Promise<CustomerRating | null> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const { data, error: fnError } = await supabase.functions.invoke('check-courier-history', {
        body: { phone },
      });

      if (fnError) {
        throw new Error(fnError.message);
      }

      setRating(data as CustomerRating);
      return data as CustomerRating;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to check customer rating';
      setError(message);
      // Return default rating for new customers - 50% (below threshold for safety)
      const defaultRating: CustomerRating = {
        success: true,
        rating: 50,
        totalDeliveries: 0,
        successfulDeliveries: 0,
        failedDeliveries: 0,
        returnedDeliveries: 0,
        source: 'new_customer',
        isFallback: true,
      };
      setRating(defaultRating);
      return defaultRating;
    } finally {
      setIsLoading(false);
    }
  };

  const reset = () => {
    setRating(null);
    setError(null);
  };

  return {
    isLoading,
    rating,
    error,
    checkCustomerRating,
    reset,
  };
};
