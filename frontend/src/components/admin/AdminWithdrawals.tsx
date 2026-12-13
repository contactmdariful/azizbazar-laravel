import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { logActivity } from '@/lib/activityLogger';
import { Copy, Loader2 } from 'lucide-react';

export const METHOD_LABEL: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', other: 'Other' };

const AdminWithdrawals = () => {
  const qc = useQueryClient();
  const [tab, setTab] = useState('pending');
  const [act, setAct] = useState<{ w: any; action: 'paid' | 'rejected' } | null>(null);
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['admin-withdrawals', tab],
    queryFn: async () => {
      let q = (supabase as any).from('reseller_withdrawals')
        .select('*, resellers(full_name, business_name, phone, wallet_balance)')
        .order('created_at', { ascending: false }).limit(200);
      if (tab !== 'all') q = q.eq('status', tab);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    refetchInterval: 30000,
  });

  const process = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc('process_reseller_withdrawal', {
        _id: act!.w.id, _action: act!.action, _transaction_ref: ref, _admin_note: note,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(act!.action === 'paid' ? 'Marked as paid' : 'Request rejected — amount returned to balance');
      logActivity({ action: `withdrawal_${act!.action}`, entityType: 'reseller_withdrawal', entityId: act!.w.id, details: { amount: act!.w.amount } } as any);
      setAct(null); setRef(''); setNote('');
      qc.invalidateQueries({ queryKey: ['admin-withdrawals'] });
      qc.invalidateQueries({ queryKey: ['pending-resellers-count'] });
      qc.invalidateQueries({ queryKey: ['admin-resellers'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Card className="mb-6">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Withdrawal requests</CardTitle>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>{['pending', 'paid', 'rejected', 'all'].map((s) => <TabsTrigger key={s} value={s} className="capitalize">{s}</TabsTrigger>)}</TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No {tab === 'all' ? '' : tab} requests.</p>
        ) : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Date</TableHead><TableHead>Reseller</TableHead><TableHead>Amount</TableHead><TableHead>Send to</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Action</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.map((w: any) => (
                <TableRow key={w.id}>
                  <TableCell className="whitespace-nowrap text-xs">{new Date(w.created_at).toLocaleString()}</TableCell>
                  <TableCell><p className="font-medium">{w.resellers?.business_name}</p><p className="text-xs text-muted-foreground">{w.resellers?.full_name} · {w.resellers?.phone}</p></TableCell>
                  <TableCell className="font-semibold">৳{Number(w.amount).toFixed(0)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <span>{METHOD_LABEL[w.method]}: {w.account_number}</span>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { navigator.clipboard.writeText(w.account_number); toast.success('Copied'); }} aria-label="Copy number"><Copy className="h-3 w-3" /></Button>
                    </div>
                    {w.account_name && <p className="text-xs text-muted-foreground">{w.account_name}</p>}
                    {w.note && <p className="text-xs text-muted-foreground">Note: {w.note}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={w.status === 'paid' ? 'default' : w.status === 'rejected' ? 'destructive' : 'secondary'} className="capitalize">{w.status}</Badge>
                    {w.transaction_ref && <p className="mt-1 text-xs">Ref: {w.transaction_ref}</p>}
                  </TableCell>
                  <TableCell className="text-right">
                    {w.status === 'pending' && (
                      <div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => setAct({ w, action: 'paid' })}>Mark paid</Button>
                        <Button size="sm" variant="outline" onClick={() => setAct({ w, action: 'rejected' })}>Reject</Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{act?.action === 'paid' ? 'Confirm payment' : 'Reject request'}</DialogTitle></DialogHeader>
          {act && (
            <div className="space-y-3">
              <p className="text-sm">৳{Number(act.w.amount).toFixed(0)} → {METHOD_LABEL[act.w.method]} {act.w.account_number}</p>
              {act.action === 'paid' && <div><Label>Transaction ID</Label><Input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} /></div>}
              <div><Label>{act.action === 'paid' ? 'Note (optional)' : 'Reason'}</Label><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></div>
              {act.action === 'rejected' && <p className="text-xs text-muted-foreground">The amount will go back to the reseller's balance.</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAct(null)}>Cancel</Button>
            <Button variant={act?.action === 'rejected' ? 'destructive' : 'default'} disabled={process.isPending || (act?.action === 'paid' && !ref.trim())} onClick={() => process.mutate()}>
              {process.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{act?.action === 'paid' ? 'Mark paid' : 'Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default AdminWithdrawals;
