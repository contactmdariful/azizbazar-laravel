import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { logActivity } from '@/lib/activityLogger';
import { Loader2 } from 'lucide-react';
import ResellerPayoutAccountsAdmin from './ResellerPayoutAccountsAdmin';

export async function callManageResellers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('manage-resellers', { body });
  if (error) {
    let msg: string | undefined;
    try { msg = (await (error as any).context?.json())?.error; } catch { /* ignore */ }
    throw new Error(msg || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

interface Props { reseller: any | null; onOpenChange: (open: boolean) => void }

const ResellerEditDialog = ({ reseller, onOpenChange }: Props) => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [f, setF] = useState<any>({});
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (reseller) {
      setF({
        full_name: reseller.full_name ?? '', phone: reseller.phone ?? '', business_name: reseller.business_name ?? '',
        page_url: reseller.page_url ?? '', address: reseller.address ?? '', nid_number: reseller.nid_number ?? '',
        admin_note: reseller.admin_note ?? '', status: reseller.status,
      });
      setEmail(reseller.email ?? ''); setPassword('');
    }
  }, [reseller]);

  const set = (k: string, v: string) => setF((p: any) => ({ ...p, [k]: v }));
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin-resellers'] });
    qc.invalidateQueries({ queryKey: ['pending-resellers-count'] });
  };

  const run = async (key: string, body: Record<string, unknown>, done: string, log: string) => {
    setBusy(key);
    try {
      const data = await callManageResellers({ ...body, reseller_id: reseller.id });
      logActivity({ action: log, entityType: 'reseller', entityId: reseller.id });
      if (key === 'update' && data?.status_changed) {
        supabase.functions.invoke('email-service', { body: { action: 'reseller_status', reseller_id: reseller.id } }).catch(() => {});
      }
      refresh();
      toast({ title: done });
      if (key === 'password') setPassword('');
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' });
    } finally { setBusy(null); }
  };

  return (
    <Dialog open={!!reseller} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Edit reseller</DialogTitle></DialogHeader>
        {reseller && (
          <div className="grid gap-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Full name *</Label><Input value={f.full_name} onChange={e => set('full_name', e.target.value)} /></div>
              <div className="space-y-2"><Label>Phone *</Label><Input value={f.phone} onChange={e => set('phone', e.target.value)} /></div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Business name *</Label><Input value={f.business_name} onChange={e => set('business_name', e.target.value)} /></div>
              <div className="space-y-2"><Label>Page URL</Label><Input value={f.page_url} onChange={e => set('page_url', e.target.value)} /></div>
            </div>
            <div className="space-y-2"><Label>Address</Label><Input value={f.address} onChange={e => set('address', e.target.value)} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>NID number</Label><Input value={f.nid_number} onChange={e => set('nid_number', e.target.value)} /></div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={f.status} onValueChange={v => set('status', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['pending', 'approved', 'rejected', 'suspended'].map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2"><Label>Admin note</Label><Textarea rows={2} value={f.admin_note} onChange={e => set('admin_note', e.target.value)} /></div>
            <Button disabled={!!busy} onClick={() => run('update', { action: 'update', ...f }, 'Reseller updated', 'reseller_updated')}>
              {busy === 'update' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save details
            </Button>

            <Separator />
            <ResellerPayoutAccountsAdmin resellerId={reseller.id} />
            <Separator />
            <div className="space-y-2">
              <Label>Login email</Label>
              <div className="flex gap-2">
                <Input type="email" value={email} onChange={e => setEmail(e.target.value)} />
                <Button variant="outline" disabled={!!busy || !email || email === reseller.email}
                  onClick={() => run('email', { action: 'change_email', email }, 'Email changed', 'reseller_email_changed')}>
                  {busy === 'email' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Change
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Set new password</Label>
              <div className="flex gap-2">
                <Input type="text" placeholder="Min 6 characters" value={password} onChange={e => setPassword(e.target.value)} />
                <Button variant="outline" disabled={!!busy || password.length < 6}
                  onClick={() => run('password', { action: 'set_password', password }, 'Password updated', 'reseller_password_reset')}>
                  {busy === 'password' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Set
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ResellerEditDialog;
