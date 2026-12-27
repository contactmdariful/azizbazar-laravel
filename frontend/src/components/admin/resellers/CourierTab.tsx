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
  const err = (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' });
  const courier = useMutation({ mutationFn: (on: boolean) => rr('admin_reseller_own_courier', { _id: id, _on: on }), onSuccess: (_d, on) => ok(on ? 'নিজের কুরিয়ার চালু' : 'নিজের কুরিয়ার বন্ধ'), onError: err });
  const revoke = useMutation({ mutationFn: () => rr('admin_reseller_revoke_api', { _id: id }), onSuccess: () => ok('API key বাতিল হয়েছে'), onError: err });
  const landing = useMutation({ mutationFn: (page: string) => rr('admin_reseller_landing_status', { _page_id: page, _on: false }), onSuccess: () => ok('পেজ বন্ধ করা হয়েছে'), onError: err });
  const nid = useMutation({ mutationFn: (v: boolean) => rr('admin_reseller_verify_nid', { _id: id, _verified: v }), onSuccess: (_d, v) => ok(v ? 'NID যাচাই করা হলো' : 'NID যাচাই তুলে নেওয়া হলো'), onError: err });
  const logout = useMutation({ mutationFn: () => rr<{ sessions: number }>('admin_reseller_logout_all', { _id: id }), onSuccess: (r) => ok(`${bn(r.sessions)}টা ডিভাইস থেকে লগআউট`), onError: err });
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  const activeKey = data.api_keys.find((k) => !k.revoked_at);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">কুরিয়ার ও API</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div><strong>নিজের কুরিয়ার ব্যবহার</strong>
            <p className="text-muted-foreground">{data.couriers.length ? data.couriers.map((c) => `${c.code}${c.is_active ? '' : ' (বন্ধ)'}`).join(', ') + ' যুক্ত' : 'কোনো কুরিয়ার যুক্ত নেই'}{data.last_own_booking ? ` · শেষ বুকিং ${ago(data.last_own_booking)}` : ''} · প্রিপেইড {taka(data.prepaid)}</p></div>
          <label className="flex items-center gap-2"><Switch checked={data.own_courier} disabled={courier.isPending} onCheckedChange={(v) => courier.mutate(v)} aria-label="নিজের কুরিয়ারের অনুমতি" />অনুমতি আছে</label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <div><strong>API key</strong>
            <p className="text-muted-foreground">{activeKey ? `চালু · ${activeKey.key_prefix}… · তৈরি ${bdDate(activeKey.created_at)} · শেষ ব্যবহার ${activeKey.last_used_at ? ago(activeKey.last_used_at) : 'কখনো না'}` : 'চালু কোনো key নেই'}</p></div>
          <Button size="sm" variant="outline" className="border-red-200 text-red-700" disabled={!activeKey || revoke.isPending} onClick={() => revoke.mutate()}>বাতিল করুন</Button>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">অ্যাকাউন্টের নিরাপত্তা</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div><strong>NID</strong><p className="text-muted-foreground">{data.nid_verified ? 'যাচাই করা হয়েছে' : 'এখনো দেখা হয়নি'}</p></div>
          <Button size="sm" variant="outline" disabled={nid.isPending} onClick={() => nid.mutate(!data.nid_verified)}>{data.nid_verified ? 'যাচাই তুলে নিন' : 'NID যাচাই করা হলো ✓'}</Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <div><strong>সব ডিভাইস থেকে লগআউট</strong><p className="text-muted-foreground">ফোন হারালে বা কেউ অ্যাকাউন্ট ব্যবহার করছে মনে হলে।</p></div>
          <Button size="sm" variant="outline" disabled={logout.isPending} onClick={() => logout.mutate()}>লগআউট করান</Button>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 lg:col-span-2">
        <h2 className="mb-2 font-semibold">ল্যান্ডিং পেজ ({bn(data.landing_pages.length)})</h2>
        <div className="divide-y text-sm">
          {data.landing_pages.length === 0 && <p className="text-muted-foreground">কোনো ল্যান্ডিং পেজ নেই।</p>}
          {data.landing_pages.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div><a href={`/lp/${p.slug}`} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{p.title}</a>
                <span className="ml-2 text-muted-foreground">{bn(p.views ?? 0)} ভিজিট · {bn(p.orders)} অর্ডার</span></div>
              {p.status === 'published'
                ? <Button size="sm" variant="outline" disabled={landing.isPending} onClick={() => landing.mutate(p.id)}>বন্ধ করুন</Button>
                : <span className="text-xs text-muted-foreground">বন্ধ (রিসেলার চালু করতে পারবে)</span>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
