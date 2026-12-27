import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { callManageResellers } from '@/components/admin/ResellerEditDialog';

/** Staff set a new password for the reseller (all their devices are signed out). */
export default function PasswordDialog({ id, open, onOpenChange, onDone }: { id: string; open: boolean; onOpenChange: (v: boolean) => void; onDone?: () => void }) {
  const { toast } = useToast();
  const [pw, setPw] = useState('');
  const save = useMutation({
    mutationFn: () => callManageResellers({ action: 'set_password', reseller_id: id, password: pw }),
    onSuccess: () => { setPw(''); onOpenChange(false); onDone?.(); toast({ title: 'New password set', description: 'Share the password with the reseller. Logged out of all devices.' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Reset password</DialogTitle><DialogDescription>Set a new password. The reseller will be logged out of all devices.</DialogDescription></DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="pw-new">New password</Label><Input id="pw-new" type="text" autoComplete="off" placeholder="At least 6 characters" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <DialogFooter><Button disabled={pw.length < 6 || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
