import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { Loader2, Trash2 } from 'lucide-react';

type Plan = {
  id: string; slug: string; name: string; price: string | number; billing_period_days: number;
  landing_page_limit: number | null; is_premium: boolean | number; is_active: boolean | number; sort_order: number; features?: string[];
};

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

const emptyForm = { slug: '', name: '', price: '0', billing_period_days: '0', landing_page_limit: '', is_premium: false, is_active: true, sort_order: '0', features: '' };

const AdminSubscriptionPlans = () => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [deleting, setDeleting] = useState<Plan | null>(null);
  const [form, setForm] = useState(emptyForm);

  const { data: plans = [], isLoading } = useQuery<Plan[]>({
    queryKey: ['admin-subscription-plans'],
    queryFn: async () => (await call({ action: 'plans_admin' })).plans || [],
  });

  const openEdit = (p: Plan) => {
    setEditing(p);
    setForm({ slug: p.slug, name: p.name, price: String(p.price), billing_period_days: String(p.billing_period_days), landing_page_limit: p.landing_page_limit === null ? '' : String(p.landing_page_limit), is_premium: !!p.is_premium, is_active: !!p.is_active, sort_order: String(p.sort_order), features: (p.features ?? []).join('\n') });
    setOpen(true);
  };

  const save = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        name: form.name, price: Number(form.price) || 0, billing_period_days: Number(form.billing_period_days) || 0,
        landing_page_limit: form.landing_page_limit === '' ? null : Number(form.landing_page_limit),
        features: form.features,
        is_premium: form.is_premium, is_active: form.is_active, sort_order: Number(form.sort_order) || 0,
      };
      if (editing) return call({ action: 'plan_update', plan_id: editing.id, ...payload });
      return call({ action: 'plan_create', slug: form.slug, ...payload });
    },
    onSuccess: () => { toast.success(editing ? 'Plan updated' : 'Plan created'); setOpen(false); qc.invalidateQueries({ queryKey: ['admin-subscription-plans'] }); qc.invalidateQueries({ queryKey: ['subscription-plans'] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const toggleActive = useMutation({
    mutationFn: async (p: Plan) => call({ action: 'plan_update', plan_id: p.id, is_active: !p.is_active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-subscription-plans'] }),
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (p: Plan) => call({ action: 'plan_delete', plan_id: p.id }),
    onSuccess: () => { toast.success('Plan deleted'); setDeleting(null); qc.invalidateQueries({ queryKey: ['admin-subscription-plans'] }); },
    onError: (e: any) => { toast.error(e.message); setDeleting(null); },
  });

  return (
    <div className="space-y-4">
      {/*
       * Business decision: the paid subscription model is exactly two plans -- Monthly and Yearly
       * (reseller_subscription_plans already seeds premium_monthly/premium_yearly, plus the
       * non-paid "free" default tier). "New plan" creation is intentionally hidden here so the
       * catalog can't drift into a third/fourth ad-hoc plan; admin can still edit the price,
       * landing-page limit etc. of the existing plans below. (plan_create/openCreate/form.slug
       * stay in the component -- and the backend action is untouched -- so this is reversible by
       * re-adding the trigger if the business ever decides to offer a third tier.)
       */}
      <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader><DialogTitle>{editing ? 'Edit plan' : 'New subscription plan'}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              {!editing && (
                <div><Label>Slug (unique, lowercase, no spaces)</Label><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} placeholder="premium_quarterly" /></div>
              )}
              <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Premium (Quarterly)" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Price (৳)</Label><Input type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
                <div><Label>Billing period (days)</Label><Input type="number" min={0} value={form.billing_period_days} onChange={(e) => setForm({ ...form, billing_period_days: e.target.value })} /></div>
              </div>
              <div><Label>Landing page limit (blank = unlimited)</Label><Input type="number" min={0} value={form.landing_page_limit} onChange={(e) => setForm({ ...form, landing_page_limit: e.target.value })} placeholder="Unlimited" /></div>
              <div><Label htmlFor="plan-features">Features shown to resellers (one per line, blank = automatic list)</Label><Textarea id="plan-features" rows={4} value={form.features} onChange={(e) => setForm({ ...form, features: e.target.value })} placeholder={'Unlimited landing pages\nShip with your own courier'} /></div>
              <div><Label>Sort order</Label><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} /></div>
              <div className="flex items-center justify-between rounded-md border p-3"><Label>Premium plan (unlocks landing pages, own courier)</Label><Switch checked={form.is_premium} onCheckedChange={(v) => setForm({ ...form, is_premium: v })} /></div>
              <div className="flex items-center justify-between rounded-md border p-3"><Label>Active (visible to resellers)</Label><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /></div>
              <Button className="w-full" disabled={save.isPending || !form.name || (!editing && !form.slug)} onClick={() => save.mutate()}>
                {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editing ? 'Save changes' : 'Create plan'}
              </Button>
            </div>
          </DialogContent>
      </Dialog>

      <Card>
        <CardHeader><CardTitle className="text-base">Plans</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
          {!isLoading && plans.length === 0 && <p className="text-sm text-muted-foreground">No plans yet.</p>}
          {plans.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-semibold">{p.name}</p>
                  <Badge variant="outline">{p.slug}</Badge>
                  {!!p.is_premium && <Badge>Premium</Badge>}
                  {!p.is_active && <Badge variant="secondary">Inactive</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">৳{Number(p.price).toFixed(0)}{p.billing_period_days > 0 ? ` / ${p.billing_period_days} days` : ' (free)'} · Landing pages: {p.landing_page_limit === null ? 'unlimited' : p.landing_page_limit}</p>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={!!p.is_active} onCheckedChange={() => toggleActive.mutate(p)} aria-label="Toggle active" />
                <Button size="sm" variant="outline" onClick={() => openEdit(p)}>Edit</Button>
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(p)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This is only possible if no reseller has ever subscribed to this plan. Deactivate it instead if resellers have used it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); if (deleting) remove.mutate(deleting); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminSubscriptionPlans;
