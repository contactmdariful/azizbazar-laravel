import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ago, bdDate, bn, rr, taka } from '@/lib/resellerAdmin';

interface Acct {
  own_courier: boolean; couriers: { id: string; code: string; is_active: number | boolean; created_at: string }[]; last_own_booking: string | null;
  api_keys: { id: string; key_prefix: string; last_used_at: string | null; revoked_at: string | null; created_at: string }[];
  landing_pages: { id: string; title: string; slug: string; status: string; views: number; orders: number }[]; nid_verified: boolean; prepaid: number;
}

/** Own courier permission, API key, landing pages, NID check and sign-out for one reseller. */
export default function CourierTab({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['reseller-profile', id, 'account'], queryFn: () => rr<Acct>('admin_reseller_account', { _id: id }) });
  const ok = (t: string) => { qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: t }); };
  const err = (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' });
  const courier = useMutation({ mutationFn: (on: boolean) => rr('admin_reseller_own_courier', { _id: id, _on: on }), onSuccess: (_d, on) => ok(on ? 'Own courier on' : 'Own courier off'), onError: err });
  const revoke = useMutation({ mutationFn: () => rr('admin_reseller_revoke_api', { _id: id }), onSuccess: () => ok('API key revoked'), onError: err });
  const landing = useMutation({ mutationFn: (page: string) => rr('admin_reseller_landing_status', { _page_id: page, _on: false }), onSuccess: () => ok('Page unpublished'), onError: err });
  const nid = useMutation({ mutationFn: (v: boolean) => rr('admin_reseller_verify_nid', { _id: id, _verified: v }), onSuccess: (_d, v) => ok(v ? 'NID verified' : 'NID verification removed'), onError: err });
  const logout = useMutation({ mutationFn: () => rr<{ sessions: number }>('admin_reseller_logout_all', { _id: id }), onSuccess: (r) => ok(`${bn(r.sessions)} devices logged out`), onError: err });
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  const activeKey = data.api_keys.find((k) => !k.revoked_at);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Courier & API</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div><strong>Own courier usage</strong>
            <p className="text-muted-foreground">{data.couriers.length ? data.couriers.map((c) => `${c.code}${c.is_active ? '' : ' (off)'}`).join(', ') + ' connected' : 'No courier connected'}{data.last_own_booking ? ` · Last booking ${ago(data.last_own_booking)}` : ''} · Prepaid {taka(data.prepaid)}</p></div>
          <label className="flex items-center gap-2"><Switch checked={data.own_courier} disabled={courier.isPending} onCheckedChange={(v) => courier.mutate(v)} aria-label="Own courier allowed" />Allowed</label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <div><strong>API key</strong>
            <p className="text-muted-foreground">{activeKey ? `On · ${activeKey.key_prefix}… · Created ${bdDate(activeKey.created_at)} · Last used ${activeKey.last_used_at ? ago(activeKey.last_used_at) : 'Never'}` : 'No active keys'}</p></div>
          <Button size="sm" variant="outline" className="border-red-200 text-red-700" disabled={!activeKey || revoke.isPending} onClick={() => revoke.mutate()}>Revoke</Button>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Account security</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div><strong>NID</strong><p className="text-muted-foreground">{data.nid_verified ? 'Verified' : 'Not checked yet'}</p></div>
          <Button size="sm" variant="outline" disabled={nid.isPending} onClick={() => nid.mutate(!data.nid_verified)}>{data.nid_verified ? 'Remove verification' : 'Mark NID verified'}</Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <div><strong>Log out of all devices</strong><p className="text-muted-foreground">If the phone is lost or someone else may be using the account.</p></div>
          <Button size="sm" variant="outline" disabled={logout.isPending} onClick={() => logout.mutate()}>Log out</Button>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 lg:col-span-2">
        <h2 className="mb-2 font-semibold">Landing pages ({bn(data.landing_pages.length)})</h2>
        <div className="divide-y text-sm">
          {data.landing_pages.length === 0 && <p className="text-muted-foreground">No landing pages.</p>}
          {data.landing_pages.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div><a href={`/lp/${p.slug}`} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{p.title}</a>
                <span className="ml-2 text-muted-foreground">{bn(p.views ?? 0)} Visits · {bn(p.orders)} Orders</span></div>
              {p.status === 'published'
                ? <Button size="sm" variant="outline" disabled={landing.isPending} onClick={() => landing.mutate(p.id)}>Turn off</Button>
                : <span className="text-xs text-muted-foreground">Off (reseller can turn it on)</span>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
