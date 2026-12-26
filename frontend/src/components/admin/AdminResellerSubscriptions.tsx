import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, UserPlus, Trash2, Ban } from 'lucide-react';

type SubRow = {
  id: string; reseller_id: string; full_name: string; business_name: string;
  plan_id: string; plan_name: string; plan_slug: string;
  price: string | number | null; plan_live_price: string | number;
  status: string; started_at: string | null; current_period_end: string | null;
  auto_renew: boolean | number; gateway: string; created_at: string;
};
type Plan = { id: string; slug: string; name: string; price: string | number; billing_period_days: number; is_active: boolean | number };
type ResellerOption = { id: string; full_name: string; business_name: string };

async function call(body: Record<string, unknown>) {
  const { data, error } = await (supabase as any).functions.invoke('manage-subscriptions', { body });
  if (error) {
    let msg: string | undefined;
    try { msg = (await (error as any).context?.json())?.error; } catch { /* ignore */ }
    throw new Error(msg || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * Admin-facing per-reseller subscription management: every subscription row across every
 * reseller in one table (who has what, at what locked-in price, active or not), plus the ability
 * to manually grant a subscription without going through the payment gateway (paid outside the
 * platform, a goodwill grant, a migrated client) and to remove a stray row. An ACTIVE row can
 * never be deleted here -- the Delete button is simply not shown for one, matching the backend's
 * own refusal -- only "Cancel auto-renew" is offered, so an existing paying/granted reseller can
 * never have their access vanish out from under them by a misclick.
 */
const AdminResellerSubscriptions = () => {
  const qc = useQueryClient();
  const [assignOpen, setAssignOpen] = useState(false);
  const [resellerId, setResellerId] = useState('');
  const [planId, setPlanId] = useState('');
  const [deleting, setDeleting] = useState<SubRow | null>(null);

  const { data: rows = [], isLoading } = useQuery<SubRow[]>({
    queryKey: ['admin-reseller-subscriptions'],
    queryFn: async () => (await call({ action: 'admin_list' })).subscriptions || [],
  });

  const { data: plans = [] } = useQuery<Plan[]>({
    queryKey: ['admin-subscription-plans'],
    queryFn: async () => (await call({ action: 'plans_admin' })).plans || [],
  });
  const premiumPlans = useMemo(() => plans.filter((p) => p.is_active), [plans]);

  const { data: resellers = [] } = useQuery<ResellerOption[]>({
    queryKey: ['admin-resellers-for-subscription-assign'],
    enabled: assignOpen,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('resellers').select('id,full_name,business_name').eq('status', 'approved').order('full_name');
      if (error) throw error;
      return data || [];
    },
  });

  const assign = useMutation({
    mutationFn: async () => call({ action: 'admin_assign', reseller_id: resellerId, plan_id: planId }),
    onSuccess: () => {
      toast.success('সাবস্ক্রিপশন দেওয়া হয়েছে');
      setAssignOpen(false); setResellerId(''); setPlanId('');
      qc.invalidateQueries({ queryKey: ['admin-reseller-subscriptions'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const cancelAutoRenew = useMutation({
    mutationFn: async (id: string) => call({ action: 'admin_cancel', subscription_id: id }),
    onSuccess: () => { toast.success('অটো-রিনিউ বন্ধ করা হয়েছে'); qc.invalidateQueries({ queryKey: ['admin-reseller-subscriptions'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => call({ action: 'admin_delete', subscription_id: id }),
    onSuccess: () => { toast.success('ডিলিট হয়েছে'); setDeleting(null); qc.invalidateQueries({ queryKey: ['admin-reseller-subscriptions'] }); },
    onError: (e: any) => { toast.error(e.message); setDeleting(null); },
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
          <DialogTrigger asChild><Button><UserPlus className="mr-2 h-4 w-4" />রিসেলারকে সাবস্ক্রিপশন দিন</Button></DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>ম্যানুয়ালি সাবস্ক্রিপশন দিন</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>রিসেলার</Label>
                <Select value={resellerId} onValueChange={setResellerId}>
                  <SelectTrigger><SelectValue placeholder="রিসেলার বেছে নিন" /></SelectTrigger>
                  <SelectContent>
                    {resellers.map((r) => <SelectItem key={r.id} value={r.id}>{r.full_name} — {r.business_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>প্ল্যান</Label>
                <Select value={planId} onValueChange={setPlanId}>
                  <SelectTrigger><SelectValue placeholder="প্ল্যান বেছে নিন" /></SelectTrigger>
                  <SelectContent>
                    {premiumPlans.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} — ৳{Number(p.price).toFixed(0)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">এই রিসেলার আগে এই প্ল্যানে থাকলে তার আগের (লক করা) মূল্যই প্রযোজ্য হবে; নতুন হলে বর্তমান তালিকা-মূল্য প্রযোজ্য হবে। কোনো পেমেন্ট গেটওয়ে চার্জ হবে না।</p>
              <Button className="w-full" disabled={!resellerId || !planId || assign.isPending} onClick={() => assign.mutate()}>
                {assign.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}নিশ্চিত করুন
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">রিসেলার সাবস্ক্রিপশনসমূহ</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
          {!isLoading && rows.length === 0 && <p className="text-sm text-muted-foreground">এখনো কোনো সাবস্ক্রিপশন নেই।</p>}
          {rows.map((s) => {
            const locked = s.price !== null && s.price !== undefined ? Number(s.price) : Number(s.plan_live_price);
            const livePrice = Number(s.plan_live_price);
            return (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold">{s.full_name}</p>
                    <span className="text-sm text-muted-foreground">({s.business_name})</span>
                    <Badge variant={s.status === 'active' ? 'default' : 'secondary'} className="capitalize">{s.status}</Badge>
                    {s.gateway === 'manual' && <Badge variant="outline">ম্যানুয়ালি দেওয়া</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {s.plan_name} · ৳{locked.toFixed(0)}{locked < livePrice ? ` (লক করা, বর্তমান তালিকা-মূল্য ৳${livePrice.toFixed(0)})` : ''}
                    {s.current_period_end ? ` · মেয়াদ শেষ: ${new Date(s.current_period_end).toLocaleDateString()}` : ''}
                    {' · '}{s.auto_renew ? 'অটো-রিনিউ চালু' : 'অটো-রিনিউ বন্ধ'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {s.status === 'active' && s.auto_renew ? (
                    <Button size="sm" variant="outline" disabled={cancelAutoRenew.isPending} onClick={() => cancelAutoRenew.mutate(s.id)}>
                      <Ban className="mr-2 h-4 w-4" />অটো-রিনিউ বন্ধ করুন
                    </Button>
                  ) : null}
                  {s.status !== 'active' && (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(s)}><Trash2 className="h-4 w-4" /></Button>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleting?.full_name}-এর এই সাবস্ক্রিপশন রেকর্ড ডিলিট করবেন?</AlertDialogTitle>
            <AlertDialogDescription>এটি শুধু ইতিহাসের একটি রেকর্ড মুছে ফেলবে (এটি এখন সক্রিয় নয়)। সক্রিয় সাবস্ক্রিপশন কখনোই ডিলিট করা যায় না।</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>ডিলিট করুন</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminResellerSubscriptions;
