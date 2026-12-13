import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PauseCircle, PlayCircle, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { formatDistanceToNow } from 'date-fns';

type Props = {
  order: { id: string; is_on_hold?: boolean | null; hold_reason?: string | null; held_at?: string | null; held_by_name?: string | null };
};

/** Put a pending order on hold (or release it) until the customer confirms. */
const OrderHoldControl = ({ order }: Props) => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState(!!order.is_on_hold);

  const run = async (hold: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc('set_order_hold', { _order_id: order.id, _hold: hold, _reason: hold ? reason.slice(0, 500) : null });
    setBusy(false);
    if (error) return toast({ title: 'Could not update hold', description: error.message, variant: 'destructive' });
    setHeld(hold);
    setReason('');
    qc.invalidateQueries({ queryKey: ['admin-orders'] });
    toast({ title: hold ? 'Order put on hold' : 'Hold released' });
  };

  return (
    <Card className={held ? 'border-accent' : undefined}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <PauseCircle className="h-4 w-4 text-accent" /> {held ? 'Order is on hold' : 'Hold this order'}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {held ? (
          <>
            {order.hold_reason && <p className="text-sm">Reason: {order.hold_reason}</p>}
            {order.held_at && (
              <p className="text-xs text-muted-foreground">
                Held {formatDistanceToNow(new Date(order.held_at), { addSuffix: true })}{order.held_by_name ? ` by ${order.held_by_name}` : ''}
              </p>
            )}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(false)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />} Release hold
            </Button>
          </>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <Input placeholder="Reason (optional, staff only)" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            <Button size="sm" disabled={busy} onClick={() => run(true)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PauseCircle className="h-4 w-4" />} Put on hold
            </Button>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Confirming or cancelling the order clears the hold automatically.</p>
      </CardContent>
    </Card>
  );
};

export default OrderHoldControl;
