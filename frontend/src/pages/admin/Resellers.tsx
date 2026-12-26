import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { logActivity } from '@/lib/activityLogger';
import { Loader2, Plus, Pencil, Trash2, Eye } from 'lucide-react';
import ResellerEditDialog, { callManageResellers } from '@/components/admin/ResellerEditDialog';
import ResellerDetailDrawer from '@/components/admin/ResellerDetailDrawer';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useResellerPendingCounts } from '@/hooks/usePendingResellersCount';

const STATUS_VARIANT: Record<string, any> = { pending: 'secondary', approved: 'default', rejected: 'destructive', suspended: 'outline' };

const Resellers = () => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState('all');
  const { data: pendingCounts } = useResellerPendingCounts();
  const { data: totalCount } = useQuery({
    queryKey: ['admin-resellers', 'total-count'],
    queryFn: async () => {
      const { count, error } = await supabase.from('resellers').select('id', { count: 'exact', head: true });
      if (error) throw error;
      return count || 0;
    },
    refetchInterval: 30000,
  });
  const [editing, setEditing] = useState<any>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const deleteReseller = useMutation({
    mutationFn: async (r: any) => { await callManageResellers({ action: 'delete', reseller_id: r.id }); logActivity({ action: 'reseller_deleted', entityType: 'reseller', entityId: r.id, details: { email: r.email } } as any); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] }); toast({ title: 'Reseller deleted' }); setDeleting(null); },
    onError: (e: any) => { toast({ title: 'Error', description: e.message, variant: 'destructive' }); setDeleting(null); },
  });

  const { data: list, isLoading } = useQuery({
    queryKey: ['admin-resellers', tab],
    queryFn: async () => {
      let q = (supabase as any).from('resellers').select('*').order('created_at', { ascending: false });
      if (tab !== 'all') q = q.eq('status', tab);
      const { data, error } = await q;
      if (error) throw error;
      return data as any[];
    },
    refetchInterval: 30000,
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await (supabase as any).from('resellers')
        .update({ status, approved_at: status === 'approved' ? new Date().toISOString() : null }).eq('id', id);
      if (error) throw error;
      logActivity({ action: `reseller_${status}`, entityType: 'reseller', entityId: id });
      supabase.functions.invoke('email-service', { body: { action: 'reseller_status', reseller_id: id } }).catch(() => {});
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] }); toast({ title: 'Updated' }); },
    onError: (e: any) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });

  // ─── Manual reseller creation ───
  const [createOpen, setCreateOpen] = useState(false);
  const emptyForm = { full_name: '', phone: '', email: '', password: '', business_name: '', page_url: '', address: '', nid_number: '', status: 'approved' };
  const [form, setForm] = useState(emptyForm);
  const setField = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const createReseller = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('manage-resellers', {
        body: { action: 'create', ...form },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] });
      logActivity({ action: 'reseller_created_manual', entityType: 'reseller', entityId: data?.reseller_id });
      toast({ title: 'Reseller created', description: `${form.full_name} can now sign in with the email and password you set.` });
      setCreateOpen(false);
      setForm(emptyForm);
    },
    onError: (e: any) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });

  return (
    <AdminLayout>
      <AdminPageHeader title="Resellers" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Total resellers <span className="ml-2 font-semibold text-foreground">{totalCount ?? '—'}</span></p>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-2 h-4 w-4" />Add Reseller</Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader><DialogTitle>Create reseller account</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label>Full name *</Label><Input value={form.full_name} onChange={e => setField('full_name', e.target.value)} /></div>
                <div className="space-y-2"><Label>Phone *</Label><Input placeholder="01XXXXXXXXX" value={form.phone} onChange={e => setField('phone', e.target.value)} /></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label>Email *</Label><Input type="email" value={form.email} onChange={e => setField('email', e.target.value)} /></div>
                <div className="space-y-2"><Label>Password *</Label><Input type="text" placeholder="Min 6 characters" value={form.password} onChange={e => setField('password', e.target.value)} /></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label>Business name *</Label><Input value={form.business_name} onChange={e => setField('business_name', e.target.value)} /></div>
                <div className="space-y-2"><Label>Page URL</Label><Input placeholder="https://facebook.com/..." value={form.page_url} onChange={e => setField('page_url', e.target.value)} /></div>
              </div>
              <div className="space-y-2"><Label>Address</Label><Input value={form.address} onChange={e => setField('address', e.target.value)} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label>NID number</Label><Input value={form.nid_number} onChange={e => setField('nid_number', e.target.value)} /></div>
                <div className="space-y-2">
                  <Label>Initial status</Label>
                  <Select value={form.status} onValueChange={v => setField('status', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="approved">Approved (instant access)</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button
                onClick={() => createReseller.mutate()}
                disabled={createReseller.isPending || !form.full_name || !form.phone || !form.email || !form.password || !form.business_name}
              >
                {createReseller.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create reseller
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <Tabs value={tab} onValueChange={setTab} className="mb-4 overflow-x-auto">
        <TabsList>
          {['all', 'pending', 'approved', 'rejected', 'suspended'].map(s => <TabsTrigger key={s} value={s} className="gap-2 capitalize">{s}{s === 'pending' && (pendingCounts?.applications || 0) > 0 && <Badge variant="destructive" className="h-5 min-w-5 px-1.5 text-xs">{pendingCounts?.applications}</Badge>}</TabsTrigger>)}
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-0">
          {isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          : !list?.length ? <p className="py-12 text-center text-muted-foreground">No resellers found</p> : (
            <Table>
              <TableHeader><TableRow>
                <TableHead>Name</TableHead><TableHead>Business</TableHead><TableHead className="hidden md:table-cell">Address</TableHead>
                <TableHead>Status</TableHead><TableHead className="hidden md:table-cell">Balance</TableHead><TableHead className="hidden md:table-cell">Prepaid</TableHead><TableHead></TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {list.map(r => (
                  <TableRow key={r.id}>
                    <TableCell><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.phone} · {r.email}</p></TableCell>
                    <TableCell><p>{r.business_name}</p>{r.page_url && <a href={r.page_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">Page</a>}</TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{r.address || '—'}{r.nid_number && <div>NID: {r.nid_number}</div>}</TableCell>
                    <TableCell><Badge variant={STATUS_VARIANT[r.status]} className="capitalize">{r.status}</Badge></TableCell>
                    <TableCell className="hidden md:table-cell">৳{Number(r.wallet_balance).toFixed(0)}</TableCell>
                    <TableCell className="hidden md:table-cell">৳{Number(r.prepaid_balance ?? 0).toFixed(0)}</TableCell>
                    <TableCell className="space-x-2 whitespace-nowrap text-right">
                      {r.status !== 'approved' && <Button size="sm" onClick={() => setStatus.mutate({ id: r.id, status: 'approved' })}>Approve</Button>}
                      {r.status === 'pending' && <Button size="sm" variant="destructive" onClick={() => setStatus.mutate({ id: r.id, status: 'rejected' })}>Reject</Button>}
                      {r.status === 'approved' && <Button size="sm" variant="outline" onClick={() => setStatus.mutate({ id: r.id, status: 'suspended' })}>Suspend</Button>}
                      <Button size="icon" variant="ghost" aria-label="View reseller details" onClick={() => setViewingId(r.id)}><Eye className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Edit reseller" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Delete reseller" className="text-destructive" onClick={() => setDeleting(r)}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <ResellerEditDialog reseller={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <ResellerDetailDrawer resellerId={viewingId} onOpenChange={(o) => !o && setViewingId(null)} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.full_name}?</AlertDialogTitle>
            <AlertDialogDescription>This permanently removes the reseller record and their login account ({deleting?.email}). This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); deleteReseller.mutate(deleting); }}>
              {deleteReseller.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
};

export default Resellers;
