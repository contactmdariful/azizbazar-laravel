import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Banner, SiteSettings, ShippingRates, SiteInfo } from '@/types/database';

export const useBanners = () => {
  return useQuery({
    queryKey: ['banners'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('banners')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      return data as Banner[];
    },
  });
};

export const useShippingRates = () => {
  return useQuery({
    queryKey: ['shipping-rates'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'shipping_rates')
        .maybeSingle();

      if (error) throw error;
      
      if (!data) {
        return { inside_dhaka: 60, outside_dhaka: 120 };
      }
      
      return data.value as unknown as ShippingRates;
    },
  });
};

export const useSiteInfo = () => {
  return useQuery({
    queryKey: ['site-info'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'site_info')
        .maybeSingle();

      if (error) throw error;
      
      if (!data) {
        return {
          name_en: 'Aziz Bazar',
          name_bn: 'আজিজ বাজার',
          phone: '',
          email: '',
          address: '',
        };
      }
      
      return data.value as unknown as SiteInfo;
    },
  });
};

export interface AdvancePaymentConfig {
  is_enabled: boolean;
  threshold_percentage: number;
  payment_type: 'shipping' | 'full';
}

export const useAdvancePaymentConfig = () => {
  return useQuery({
    queryKey: ['advance-payment-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'advance_payment_config')
        .maybeSingle();

      if (error) throw error;
      
      if (!data) {
        return {
          is_enabled: false,
          threshold_percentage: 60,
          payment_type: 'shipping' as const,
        };
      }
      
      return data.value as unknown as AdvancePaymentConfig;
    },
  });
};

export interface PaymentGatewayConfig {
  is_enabled: boolean;
  is_sandbox: boolean;
  uddoktapay_api_key: string;
  uddoktapay_api_url: string;
}

export const usePaymentGatewayConfig = () => {
  return useQuery({
    queryKey: ['payment-gateway-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'payment_gateway')
        .maybeSingle();

      if (error) throw error;
      
      if (!data) {
        return {
          is_enabled: false,
          is_sandbox: true,
          uddoktapay_api_key: '',
          uddoktapay_api_url: 'https://sandbox.uddoktapay.com/api',
        };
      }
      
      return data.value as unknown as PaymentGatewayConfig;
    },
  });
};

export interface OrderLimitConfig {
  is_enabled: boolean;
  time_window_hours: number;
  max_orders: number;
}

export const useOrderLimitConfig = () => {
  return useQuery({
    queryKey: ['order-limit-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'order_limit_config')
        .maybeSingle();

      if (error) throw error;
      
      if (!data) {
        return {
          is_enabled: true,
          time_window_hours: 24,
          max_orders: 1,
        };
      }
      
      return data.value as unknown as OrderLimitConfig;
    },
  });
};
