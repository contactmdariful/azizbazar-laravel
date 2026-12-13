import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface SendNotificationParams {
  order_id: string;
  new_status: string;
  tracking_code?: string;
}

export const useSendOrderNotification = () => {
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (params: SendNotificationParams) => {
      const { data, error } = await supabase.functions.invoke('order-status-notification', {
        body: params,
      });

      if (error) {
        throw error;
      }

      return data;
    },
    onSuccess: (data) => {
      if (data?.success) {
        toast({
          title: 'SMS notification sent',
          description: 'Customer has been notified about the status change',
        });
      }
    },
    onError: (error) => {
      console.error('Failed to send SMS notification:', error);
      // Don't show error toast - SMS is optional, don't interrupt workflow
    },
  });
};
