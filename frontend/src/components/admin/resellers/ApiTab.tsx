import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ago, bdDate, bn, rr, taka } from '@/lib/resellerAdmin';

interface Key { id: string; label: string; prefix: string; created_at: string; last_used_at: string | null; today: { requests: number; errors: number }; week: { requests: number; errors: number } }
interface Hook { id: string; url: string; active: boolean; consecutive_failures: number }
interface Delivery { id: string; event: string; status: string; attempts: number; response_code: number | null; response_excerpt: string | null; created_at: string; subject: string | null; site: string | null }
interface ApiState {
  premium: boolean; keys: Key[]; webhooks: Hook[]; deliveries: Delivery[]; api_orders: number; api_orders_30d: number;
  recent_api_orders: { id: string; order_number: string; reseller_external_id: string; source_site?: string | null; external_number?: string | null; status: string; total: number; created_at: string }[];
}

const STATUS: Record<string, string> = { sent: 'bg-emerald-100 text-emerald-800', pending: 'bg-amber-100 text-amber-800', failed: 'bg-red-100 text-red-800' };

/** Admin → reseller → Website API: keys and their use, webhooks and their health, orders that came from websites. */
export default function ApiTab({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['reseller-profile', id, 'api'], queryFn: () => rr<ApiState>('admin_reseller_api', { _id: id }), refetchInterval: 60000 });
  const revoke = useMutation({
    mutationFn: (keyId: string) => rr('admin_reseller_api_revoke', { _id: id, _key_id: keyId }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: 'API key revoked' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  const failing = data.webhooks.filter((h) => h.active && h.consecutive_failures >= 3);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[['Plan', data.premium ? 'Premium (API on)' : 'No Premium — API off'], ['API keys', bn(data.keys.length)], ['Websites (webhooks)', bn(data.webhooks.length)], ['Website orders · 30 days', bn(data.api_orders_30d)]].map(([l, v]) => (
          <div key={l} className="rounded-lg border bg-card p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-lg font-semibold">{v}</p></div>
        ))}
      </div>
      {failing.length > 0 && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{failing.length === 1 ? 'One website is' : `${failing.length} websites are`} not accepting updates ({failing.map((h) => new URL(h.url).host).join(', ')}). The reseller's stock and order status there may be out of date.</p>}

      <section className="rounded-lg border bg-card p-4">
        <h3 className="mb-3 font-semibold">API keys</h3>
        {data.keys.length === 0 ? <p className="text-sm text-muted-foreground">No active keys.</p> : <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-1.5">Name</th><th scope="col">Created</th><th scope="col">Last used</th><th scope="col">Today</th><th scope="col">7 days</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{data.keys.map((k) => <tr key={k.id} className="border-t">
            <td className="py-2"><span className="font-medium">{k.label}</span> <span className="font-mono text-xs text-muted-foreground">{k.prefix}…</span></td>
            <td>{bdDate(k.created_at)}</td><td>{k.last_used_at ? ago(k.last_used_at) : 'never'}</td>
            <td>{bn(k.today.requests)}{k.today.errors ? <span className="text-red-700"> · {bn(k.today.errors)} errors</span> : null}</td>
            <td>{bn(k.week.requests)}{k.week.errors ? <span className="text-red-700"> · {bn(k.week.errors)} errors</span> : null}</td>
            <td className="text-right"><Button size="sm" variant="ghost" className="text-red-700" disabled={revoke.isPending} onClick={() => { if (window.confirm(`Revoke "${k.label}"? The reseller's website using it stops working until they add a new key.`)) revoke.mutate(k.id); }}>Revoke</Button></td>
          </tr>)}</tbody>
        </table>}
      </section>

      <section className="rounded-lg border bg-card p-4">
        <h3 className="mb-3 font-semibold">Websites receiving updates</h3>
        {data.webhooks.length === 0 ? <p className="text-sm text-muted-foreground">None. Their website gets changes only when it asks (or not at all).</p> : <ul className="space-y-1.5 text-sm">{data.webhooks.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-2">
          <span className="break-all font-mono text-xs">{h.url}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${!h.active ? 'bg-muted text-muted-foreground' : h.consecutive_failures >= 3 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>{!h.active ? 'off' : h.consecutive_failures >= 3 ? `failing (${h.consecutive_failures})` : 'working'}</span>
        </li>)}</ul>}
        {data.deliveries.length > 0 && <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-1.5">Time</th><th scope="col">Website</th><th scope="col">Event</th><th scope="col">About</th><th scope="col">Result</th></tr></thead>
          <tbody>{data.deliveries.map((d) => <tr key={d.id} className="border-t align-top">
            <td className="py-1.5">{ago(d.created_at)}</td><td className="text-xs">{d.site ?? '—'}</td><td className="font-mono text-xs">{d.event}</td><td className="max-w-[180px] truncate">{d.subject ?? '—'}</td>
            <td><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[d.status] ?? ''}`}>{d.status}</span> <span className="text-xs text-muted-foreground">{d.response_code ? `HTTP ${d.response_code}` : ''}</span>{d.status === 'failed' && d.response_excerpt && <p className="max-w-[260px] truncate text-xs text-red-700" title={d.response_excerpt}>{d.response_excerpt}</p>}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>

      <section className="rounded-lg border bg-card p-4">
        <h3 className="mb-3 font-semibold">Orders from their website ({bn(data.api_orders)} total)</h3>
        {data.recent_api_orders.length === 0 ? <p className="text-sm text-muted-foreground">No orders have come through the API yet.</p> : <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-1.5">Order</th><th scope="col">Their order id</th><th scope="col">Status</th><th scope="col">Total</th><th scope="col">Placed</th></tr></thead>
          <tbody>{data.recent_api_orders.map((o) => <tr key={o.id} className="border-t"><td className="py-1.5"><Link className="font-medium text-primary hover:underline" to={`/admin/orders/${o.order_number}`}>{o.order_number}</Link></td><td className="text-xs">{o.source_site ? <>{o.source_site} <span className="font-mono">#{o.external_number ?? o.reseller_external_id}</span></> : <span className="font-mono">{o.reseller_external_id}</span>}</td><td>{o.status}</td><td>{taka(o.total)}</td><td>{ago(o.created_at)}</td></tr>)}</tbody>
        </table>}
      </section>
    </div>
  );
}
