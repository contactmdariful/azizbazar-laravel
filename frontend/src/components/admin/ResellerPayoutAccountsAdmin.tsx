import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { logActivity } from '@/lib/activityLogger';
import { PAYOUT_LABEL } from '@/components/reseller/ResellerPayoutAccounts';

const ResellerPayoutAccountsAdmin = ({ resellerId }: { resellerId: string }) => {
  const qc = useQueryClient();
  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ['admin-payout-accounts', resellerId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('reseller_payout_accounts').select('*').eq('reseller_id', resellerId).order('created_at');
      if (error) throw error;
      return data || [];
    },
  });

  const toggle = async (a: any, v: boolean) => {
    const { error } = await (supabase as any).from('reseller_payout_accounts').update({ allow_edit: v }).eq('id', a.id);
    if (error) { toast.error(error.message); return; }
    logActivity({ action: v ? 'payout_edit_allowed' : 'payout_edit_locked', entityType: 'reseller', entityId: resellerId, details: { method: a.method } } as any);
    toast.success(v ? 'Edit allowed. The reseller can update this account once, with an OTP.' : 'Account locked');
    qc.invalidateQueries({ queryKey: ['admin-payout-accounts', resellerId] });
  };

  return (
    <div className="space-y-2">
      <Label>Payout accounts</Label>
      {isLoading ? null : accounts.length === 0 ? <p className="text-sm text-muted-foreground">No payout account added yet.</p> : accounts.map((a: any) => (
        <div key={a.id} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
          <div className="min-w-0">
            <p className="font-medium">{PAYOUT_LABEL[a.method]}</p>
            <p className="truncate text-xs text-muted-foreground">
              {a.method === 'bank' ? `${a.bank_name}${a.branch_name ? ', ' + a.branch_name : ''} · A/C ${a.account_number}${a.routing_number ? ' · Routing ' + a.routing_number : ''}` : a.account_number}
              {a.account_name ? ` · ${a.account_name}` : ''} · verified {new Date(a.verified_at).toLocaleDateString()}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-xs text-muted-foreground">Allow edit</span>
            <Switch checked={a.allow_edit} onCheckedChange={(v) => toggle(a, v)} />
          </div>
        </div>
      ))}
    </div>
  );
};

export default ResellerPayoutAccountsAdmin;
