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
    onSuccess: () => { setPw(''); onOpenChange(false); onDone?.(); toast({ title: 'নতুন পাসওয়ার্ড দেওয়া হয়েছে', description: 'রিসেলারকে পাসওয়ার্ডটা জানিয়ে দিন। সব ডিভাইস থেকে লগআউট হয়েছে।' }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>পাসওয়ার্ড রিসেট</DialogTitle><DialogDescription>নতুন পাসওয়ার্ড দিন। রিসেলার সব ডিভাইস থেকে লগআউট হবে।</DialogDescription></DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="pw-new">নতুন পাসওয়ার্ড</Label><Input id="pw-new" type="text" autoComplete="off" placeholder="অন্তত ৬ অক্ষর" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <DialogFooter><Button disabled={pw.length < 6 || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}সেভ করুন</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
