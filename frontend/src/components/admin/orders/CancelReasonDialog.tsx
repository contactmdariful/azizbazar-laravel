import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Why an order is cancelled: recorded with the cancellation so reports can show what loses orders. Zabely parity. */
export const CANCEL_REASONS = [
  { value: 'no_answer', label: 'No answer / phone off' },
  { value: 'fake', label: 'Fake / wrong number' },
  { value: 'changed_mind', label: 'Does not want it / changed mind' },
  { value: 'price', label: 'Price or delivery charge too high' },
  { value: 'duplicate', label: 'Duplicate order' },
  { value: 'out_of_stock', label: 'Out of stock' },
  { value: 'delivery_time', label: 'Delivery too slow' },
  { value: 'other', label: 'Other reason' },
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number]['value'];
export const cancelReasonLabel = (v: string | null | undefined) => CANCEL_REASONS.find((r) => r.value === v)?.label ?? null;

interface Props {
  open: boolean;
  busy?: boolean;
  onCancel: (reason: CancelReason) => void;
  onClose: () => void;
}

export default function CancelReasonDialog({ open, busy, onCancel, onClose }: Props) {
  const [reason, setReason] = useState<CancelReason | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setReason(null); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel order</DialogTitle>
          <DialogDescription>Why is it being cancelled? (shown in reports)</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Cancel reason" className="grid gap-2">
          {CANCEL_REASONS.map((r) => (
            <button key={r.value} type="button" role="radio" aria-checked={reason === r.value} onClick={() => setReason(r.value)}
              className={cn('rounded-lg border px-3 py-2.5 text-left text-sm', reason === r.value ? 'border-destructive bg-destructive/5 font-semibold' : 'border-border')}>
              {r.label}
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { setReason(null); onClose(); }}>Keep order</Button>
          <Button variant="destructive" disabled={!reason || busy} onClick={() => reason && onCancel(reason)}>Cancel it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
