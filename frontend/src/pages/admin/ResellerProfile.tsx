import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft } from 'lucide-react';
import ResellerEditDialog from '@/components/admin/ResellerEditDialog';
import { bdDate, bn, rr, STATUS_LABEL, STATUS_TONE } from '@/lib/resellerAdmin';
import type { ResellerOverview } from '@/components/admin/resellers/types';
import OverviewTab from '@/components/admin/resellers/OverviewTab';
import OrdersTab from '@/components/admin/resellers/OrdersTab';
import WalletTab from '@/components/admin/resellers/WalletTab';
import PaymentsTab from '@/components/admin/resellers/PaymentsTab';
import SubscriptionTab from '@/components/admin/resellers/SubscriptionTab';
import CourierTab from '@/components/admin/resellers/CourierTab';
import TicketsTab from '@/components/admin/resellers/TicketsTab';
import NotesTab from '@/components/admin/resellers/NotesTab';
import MessageDialog from '@/components/admin/resellers/MessageDialog';
import PasswordDialog from '@/components/admin/resellers/PasswordDialog';

const TABS = [
  { key: 'overview', label: 'সারাংশ' }, { key: 'orders', label: 'অর্ডার' }, { key: 'wallet', label: 'ওয়ালেট' }, { key: 'payments', label: 'উইথড্র ও পেমেন্ট' },
  { key: 'subscription', label: 'সাবস্ক্রিপশন' }, { key: 'courier', label: 'কুরিয়ার, API ও স্টোর' }, { key: 'tickets', label: 'টিকিট' }, { key: 'notes', label: 'নোট ও লগ' },
] as const;

/** Admin → Resellers → one reseller: overview and every tool to look after their account. */
export default function ResellerProfile() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab')! : 'overview';
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [msgOpen, setMsgOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['reseller-profile', id, 'overview'], queryFn: () => rr<ResellerOverview>('admin_reseller_overview', { _id: id }), enabled: !!id });
  const refresh = () => qc.invalidateQueries({ queryKey: ['reseller-profile', id] });

  const setStatus = useMutation({
    mutationFn: (status: string) => rr('admin_resellers_set_status', { _ids: [id], _status: status }),
    onSuccess: (_d, status) => { refresh(); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); toast({ title: STATUS_LABEL[status] ?? status }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const openEdit = () => { if (data?.reseller) setEditing(data.reseller as unknown as Record<string, unknown>); };

  if (error) return <AdminLayout><p className="text-destructive">{(error as Error).message}</p></AdminLayout>;
  const r = data?.reseller;
  return (
    <AdminLayout>
      <div className="space-y-4">
        <Link to="/admin/resellers" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ArrowLeft className="h-4 w-4" />সব রিসেলার</Link>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
          {isLoading || !r ? <Skeleton className="h-16 w-80" /> : (
            <div className="flex min-w-0 items-center gap-4">
              {r.avatar_url ? <img src={r.avatar_url} alt="" className="h-16 w-16 rounded-full object-cover" /> : <div className="grid h-16 w-16 place-items-center rounded-full bg-orange-100 text-2xl font-bold text-orange-700" aria-hidden>{(r.business_name || r.full_name).charAt(0)}</div>}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold">{r.business_name || r.full_name}</h1>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[r.status] ?? ''}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                  {data.plan.premium && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{data.plan.name}{data.plan.ends ? ` · ${bdDate(data.plan.ends)} পর্যন্ত` : ''}</span>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{r.full_name} · {r.phone}{r.email ? ` · ${r.email}` : ''} · যোগ দিয়েছে {bdDate(r.created_at)}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  <span className={`rounded-md px-2 py-0.5 ${r.phone_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{r.phone_verified ? '✓ ফোন যাচাই' : 'ফোন যাচাই হয়নি'}</span>
                  <span className={`rounded-md px-2 py-0.5 ${r.email_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{r.email_verified ? '✓ ইমেইল যাচাই' : 'ইমেইল যাচাই হয়নি'}</span>
                  {r.nid_number && <span className={`rounded-md px-2 py-0.5 ${r.nid_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{r.nid_verified ? '✓ NID দেখা হয়েছে' : 'NID দেখা বাকি'}</span>}
                  <span className="rounded-md bg-muted px-2 py-0.5">{r.own_courier ? `নিজের কুরিয়ার${r.own_courier_code ? `: ${r.own_courier_code}` : ''}` : 'Aziz Bazar কুরিয়ার'}</span>
                </div>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={openEdit}>এডিট</Button>
            <Button variant="outline" onClick={() => setMsgOpen(true)}>মেসেজ / নোটিশ</Button>
            <Button variant="outline" onClick={() => setPwOpen(true)}>পাসওয়ার্ড রিসেট</Button>
            {r?.status === 'approved' && <Button variant="outline" className="border-red-200 text-red-700" disabled={setStatus.isPending} onClick={() => setStatus.mutate('suspended')}>সাসপেন্ড</Button>}
            {r && r.status !== 'approved' && <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={setStatus.isPending} onClick={() => setStatus.mutate('approved')}>{r.status === 'pending' ? 'অনুমোদন দিন' : 'আবার চালু করুন'}</Button>}
            {r?.status === 'pending' && <Button variant="outline" className="border-red-200 text-red-700" disabled={setStatus.isPending} onClick={() => setStatus.mutate('rejected')}>বাতিল</Button>}
          </div>
        </section>

        <nav aria-label="রিসেলারের অংশ" className="flex gap-1 overflow-x-auto border-b text-sm">
          {TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => setParams(t.key === 'overview' ? {} : { tab: t.key })} aria-current={tab === t.key ? 'page' : undefined}
              className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 ${tab === t.key ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
              {t.label}
              {t.key === 'orders' && data ? ` ${bn(data.kpis.total_orders)}` : ''}
              {t.key === 'tickets' && data?.open_tickets ? <span className="ml-1 text-red-700">•{bn(data.open_tickets)}</span> : null}
            </button>
          ))}
        </nav>

        {tab === 'overview' && <OverviewTab id={id} data={data} loading={isLoading} onTab={(t) => setParams({ tab: t })} />}
        {tab === 'orders' && <OrdersTab id={id} />}
        {tab === 'wallet' && <WalletTab id={id} />}
        {tab === 'payments' && <PaymentsTab id={id} />}
        {tab === 'subscription' && <SubscriptionTab id={id} />}
        {tab === 'courier' && <CourierTab id={id} />}
        {tab === 'tickets' && <TicketsTab id={id} />}
        {tab === 'notes' && <NotesTab id={id} />}
      </div>

      <ResellerEditDialog reseller={editing} onOpenChange={(o) => { if (!o) { setEditing(null); refresh(); } }} />
      <MessageDialog ids={[id]} open={msgOpen} onOpenChange={setMsgOpen} onSent={refresh} />
      <PasswordDialog id={id} open={pwOpen} onOpenChange={setPwOpen} onDone={refresh} />
    </AdminLayout>
  );
}
