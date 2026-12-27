import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { rr } from '@/lib/resellerAdmin';

/** A notice on the reseller's dashboard, optionally also by SMS / WhatsApp. */
export default function MessageDialog({ ids, open, onOpenChange, onSent }: { ids: string[]; open: boolean; onOpenChange: (v: boolean) => void; onSent?: () => void }) {
  const { toast } = useToast();
  const [m, setM] = useState({ title: '', message: '', sms: true });
  const send = useMutation({
    mutationFn: () => rr('admin_resellers_message', { _ids: ids, _title: m.title, _message: m.message, _sms: m.sms }),
    onSuccess: () => { setM({ title: '', message: '', sms: true }); onOpenChange(false); onSent?.(); toast({ title: 'Sent' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Message / notice</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="md-title">Title</Label><Input id="md-title" value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="md-body">Message</Label><Textarea id="md-body" rows={4} value={m.message} onChange={(e) => setM({ ...m, message: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={m.sms} onCheckedChange={(v) => setM({ ...m, sms: v === true })} />Also send by SMS / WhatsApp</label>
          <p className="text-xs text-muted-foreground">The notice shows on the reseller's dashboard.</p>
        </div>
        <DialogFooter><Button disabled={send.isPending || !m.title.trim() || !m.message.trim()} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
