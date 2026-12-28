import { useMutation, useQueryClient } from '@tanstack/react-query';
import CancelReasonDialog from '@/components/admin/orders/CancelReasonDialog';
import { logActivity } from '@/lib/activityLogger';
import { useState } from 'react';
import { Phone, MessageSquareText, Loader2, PhoneCall, CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useFooterSettings } from '@/hooks/useFooterSettings';
import { useSiteInfo } from '@/hooks/useSettings';
import { whatsappConfirmLink } from '@/lib/orderContact';
import { confirmReminderSms } from '@/lib/sms';

type Props = { order: { id: string; order_number: string; customer_name: string; customer_phone: string; total: number | string } };

/** Quick ways to reach a customer whose order is still waiting for confirmation. */
const OrderConfirmContact = ({ order }: Props) => {
  const { toast } = useToast();
  const { data: footer } = useFooterSettings();
  const { data: siteInfo } = useSiteInfo();
  const [sending, setSending] = useState(false);
  const queryClient = useQueryClient();
  const [askReason, setAskReason] = useState(false);
  const decide = useMutation({
    mutationFn: async ({ status, reason }: { status: 'confirmed' | 'cancelled'; reason?: string }) => {
      const { error } = await supabase.from('orders').update({ status, ...(reason ? { cancel_reason: reason } : {}) }).eq('id', order.id);
      if (error) throw error;
      return status;
    },
    onSuccess: (status) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: status === 'confirmed' ? 'Order confirmed' : 'Order cancelled' });
      logActivity({ action: 'status_change', entityType: 'order', entityId: order.id, details: { status } });
      // The customer's confirmation message (and the Purchase event for ads), as from the orders list.
      if (status === 'confirmed') {
        supabase.functions.invoke('order-status-notification', { body: { order_id: order.id, new_status: status } }).catch(console.error);
      }
    },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });
  const storeName = siteInfo?.name_en || 'Aziz Bazar';
  const storePhone = footer?.contact_phone || footer?.whatsapp_number || '';
  const waLink = whatsappConfirmLink(order, storeName);

  let smsPreview = '';
  let smsError = '';
  try { smsPreview = confirmReminderSms(order.order_number, storePhone, storeName); } catch (e) { smsError = (e as Error).message; }

  const sendSms = async () => {
    if (!smsPreview) return;
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-sms', {
        body: { phone: order.customer_phone, message: smsPreview, order_id: order.id, order_number: order.order_number },
      });
      if (error) {
        let detail = error.message;
        try { const body = await (error as { context?: Response }).context?.json(); if (body?.error) detail = body.error; } catch { /* keep generic */ }
        throw new Error(detail);
      }
      if (data?.success === false) throw new Error(data?.error || 'SMS failed');
      toast({ title: 'Reminder SMS sent', description: `Sent to ${order.customer_phone}` });
    } catch (e) {
      toast({ title: 'SMS not sent', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="border-l-4 border-l-accent">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2"><PhoneCall className="h-4 w-4" /> Confirm with customer</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">This order is waiting for confirmation. Reach the customer, then confirm or cancel it.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button className="w-full" disabled={decide.isPending} onClick={() => decide.mutate({ status: 'confirmed' })}>
            {decide.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
            Confirm order
          </Button>
          <Button variant="outline" className="w-full text-destructive hover:text-destructive" disabled={decide.isPending} onClick={() => setAskReason(true)}>
            <XCircle className="mr-2 h-4 w-4" /> Cancel order
          </Button>
        </div>
        <CancelReasonDialog open={askReason} busy={decide.isPending} onClose={() => setAskReason(false)}
          onCancel={(reason) => { setAskReason(false); decide.mutate({ status: 'cancelled', reason }); }} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {waLink ? (
            <Button asChild variant="whatsapp" className="w-full">
              <a href={waLink} target="_blank" rel="noopener noreferrer"><WhatsAppIcon className="mr-2 h-4 w-4" /> WhatsApp</a>
            </Button>
          ) : (
            <Button variant="whatsapp" className="w-full" disabled title="Customer phone is not a valid Bangladesh mobile number"><WhatsAppIcon className="mr-2 h-4 w-4" /> WhatsApp</Button>
          )}
          <Button asChild variant="call" className="w-full">
            <a href={`tel:${order.customer_phone}`}><Phone className="mr-2 h-4 w-4" /> Call</a>
          </Button>
          <Button variant="outline" className="w-full" onClick={sendSms} disabled={!smsPreview || sending} title={smsError || smsPreview}>
            {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageSquareText className="mr-2 h-4 w-4" />}
            {sending ? 'Sending…' : 'SMS reminder'}
          </Button>
        </div>
        {smsError ? (
          <p className="text-xs text-destructive">{smsError}</p>
        ) : (
          <p className="text-xs text-muted-foreground break-words"><span className="font-medium">SMS:</span> {smsPreview}</p>
        )}
      </CardContent>
    </Card>
  );
};

export default OrderConfirmContact;
