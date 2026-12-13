import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, RefreshCw } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';

const RESULT_STYLE: Record<string, { label: string; variant: 'default' | 'destructive' | 'secondary' | 'outline' }> = {
  success: { label: 'Success', variant: 'default' },
  failed: { label: 'Failed', variant: 'destructive' },
  error: { label: 'Error', variant: 'destructive' },
  skipped: { label: 'Skipped', variant: 'secondary' },
  already_sent: { label: 'Already sent', variant: 'outline' },
};
const TRIGGER_LABEL: Record<string, string> = { status_change: 'Status change', manual_retry: 'Manual resend', staff_consent: 'Chat order (staff consent)' };

const reasonOf = (r: any) =>
  r?.error?.error_user_msg || r?.error?.message || r?.reason || r?.error ||
  (r?.events_received ? `Meta received ${r.events_received} event` : '');

interface Props { orderId: string | null; orderNumber?: string; tracking?: any; onClose: () => void; onRetry: (orderId: string, chatConsent?: { matching: boolean }) => Promise<void>; }

export default function MetaEventHistoryDialog({ orderId, orderNumber, tracking, onClose, onRetry }: Props) {
  const [retrying, setRetrying] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const { data: logs = [], isLoading, refetch } = useQuery({
    queryKey: ['meta-event-logs', orderId],
    enabled: !!orderId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('meta_event_logs').select('*').eq('order_id', orderId).order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const retry = async () => {
    if (!orderId) return;
    setRetrying(true);
    try { await onRetry(orderId, agreed ? { matching: true } : undefined); setAgreed(false); await refetch(); } finally { setRetrying(false); }
  };

  return (
    <Dialog open={!!orderId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Meta Purchase history · {orderNumber}</DialogTitle>
          <DialogDescription>
            {tracking?.purchase_sent_at ? `Last sent: ${new Date(tracking.purchase_sent_at).toLocaleString()}` : 'Purchase has not been delivered yet.'}
            {' · '}Browser data: {tracking?.fbc ? 'ad click ✓' : 'no ad click'}, {tracking?.fbp ? 'pixel ✓' : 'no pixel'}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground mr-auto">
            <Checkbox checked={agreed} onCheckedChange={v => setAgreed(v === true)} />
            WhatsApp/Messenger/phone order — customer agreed to share order details with Facebook
          </label>
          <Button size="sm" variant="outline" onClick={retry} disabled={retrying}>
            {retrying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Resend Purchase
          </Button>
        </div>
        {isLoading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : logs.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">No attempts recorded yet. (History starts from now; older attempts only show the last result above.)</p>
        ) : (
          <ol className="space-y-3">
            {logs.map((l: any) => {
              const s = RESULT_STYLE[l.result] || { label: l.result, variant: 'outline' as const };
              return (
                <li key={l.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant={s.variant}>{s.label}</Badge>
                    <span className="font-medium">{new Date(l.created_at).toLocaleString()}</span>
                    <span className="text-muted-foreground">· {TRIGGER_LABEL[l.trigger] || l.trigger}</span>
                    {l.http_status && <span className="text-muted-foreground">· HTTP {l.http_status}</span>}
                    {l.value != null && <span className="text-muted-foreground">· ৳{Number(l.value).toLocaleString()}</span>}
                  </div>
                  {reasonOf(l.response) && <p className="text-sm">{String(reasonOf(l.response))}</p>}
                  {l.response && (
                    <details>
                      <summary className="text-xs text-muted-foreground cursor-pointer">Meta API response</summary>
                      <pre className="mt-1 text-xs bg-muted rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">{JSON.stringify(l.response, null, 2)}</pre>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
