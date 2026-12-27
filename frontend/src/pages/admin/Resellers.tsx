import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Download, Loader2, Plus, Search } from 'lucide-react';
import { useResellerPendingCounts } from '@/hooks/usePendingResellersCount';
import { ago, bn, downloadText, rr, STATUS_LABEL, STATUS_TONE, taka, type ResellerRow, type ResellerSummary } from '@/lib/resellerAdmin';
import ResellerCreateDialog from '@/components/admin/resellers/ResellerCreateDialog';

const TABS = ['all', 'pending', 'approved', 'suspended', 'rejected'] as const;

function Kpi({ label, value, sub, tone, to }: { label: string; value: string; sub?: string; tone?: string; to?: string }) {
  return (
    <div className={`rounded-xl border bg-card p-4 ${tone === 'warn' ? 'border-orange-200' : ''}`}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tone === 'warn' ? 'text-orange-700' : ''}`}>{value}</p>
      {to ? <Link to={to} className="text-xs font-medium text-primary hover:underline">{sub}</Link> : sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Rate({ value, bad }: { value: number | null; bad?: boolean }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return <span className={`font-semibold ${bad ? 'text-red-700' : value >= 80 ? 'text-emerald-700' : 'text-amber-700'}`}>{bn(value)}%</span>;
}

/** Admin → Resellers: every reseller with sales, delivery and wallet, filters and bulk actions. */
export default function Resellers() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get('status') || '') ? params.get('status')! : 'all';
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState('all');
  const [courier, setCourier] = useState('all');
  const [risk, setRisk] = useState('all');
  const [sort, setSort] = useState('newest');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [msg, setMsg] = useState({ title: '', message: '', sms: false });
  const [page, setPage] = useState(1);
  const size = 25;
  const { data: pending } = useResellerPendingCounts();

  const { data: summary } = useQuery({ queryKey: ['admin-resellers', 'summary'], queryFn: () => rr<ResellerSummary>('admin_resellers_summary'), refetchInterval: 60_000 });
  const { data: list = [], isLoading } = useQuery({
    queryKey: ['admin-resellers', 'list', tab, search, plan, courier, risk, sort],
    queryFn: () => rr<ResellerRow[]>('admin_resellers_list', { _status: tab, _search: search, _plan: plan === 'all' ? '' : plan, _courier: courier === 'all' ? '' : courier, _risk: risk === 'all' ? '' : risk, _sort: sort }),
    refetchInterval: 60_000,
  });
  const rows = useMemo(() => list.slice((page - 1) * size, page * size), [list, page]);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] }); };

  const setStatus = useMutation({
    mutationFn: ({ ids, status }: { ids: string[]; status: string }) => rr<{ changed: number }>('admin_resellers_set_status', { _ids: ids, _status: status }),
    onSuccess: (r, v) => { refresh(); setSelected(new Set()); toast({ title: `${bn(r.changed)} জন ${STATUS_LABEL[v.status] ?? v.status}` }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const sendMsg = useMutation({
    mutationFn: () => rr('admin_resellers_message', { _ids: [...selected], _title: msg.title, _message: msg.message, _sms: msg.sms }),
    onSuccess: () => { setMsgOpen(false); setMsg({ title: '', message: '', sms: false }); setSelected(new Set()); toast({ title: 'নোটিশ পাঠানো হয়েছে' }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });

  const counts = summary?.status_counts ?? {};
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    downloadText('resellers.csv', ['Business,Name,Phone,Status,Plan,Month sales,Month orders,Delivered %,Return %,Wallet,Pending,Prepaid,Last order',
      ...list.map((r) => [r.business_name, r.full_name, r.phone, r.status, r.plan, r.month_sales, r.month_orders, r.delivered_rate ?? '', r.return_rate ?? '', r.wallet_balance, r.pending_balance, r.prepaid_balance, r.last_order_at ?? ''].map(esc).join(','))].join('\n'));
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">রিসেলার</h1>
            <p className="text-sm text-muted-foreground">সব রিসেলার, তাদের বিক্রি, ওয়ালেট আর ঝুঁকি এক জায়গায়</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv}><Download className="mr-2 h-4 w-4" />CSV ডাউনলোড</Button>
            <Button onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />নতুন রিসেলার</Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Kpi label="মোট রিসেলার" value={summary ? bn(summary.total) : '…'} sub={summary ? `এই মাসে নতুন ${bn(summary.new_this_month)}` : undefined} />
          <Kpi label="অনুমোদনের অপেক্ষায়" value={summary ? bn(summary.pending) : '…'} tone={summary?.pending ? 'warn' : undefined} sub={summary?.pending ? 'এখনই দেখুন →' : undefined} to="/admin/resellers?status=pending" />
          <Kpi label="এই মাসে সক্রিয়" value={summary ? bn(summary.active_this_month) : '…'} sub="অন্তত ১টা অর্ডার" />
          <Kpi label="ওয়ালেটে রিসেলারদের পাওনা" value={summary ? taka(summary.wallet_owed) : '…'} sub={summary ? `পেন্ডিং ${taka(summary.pending_owed)} আলাদা` : undefined} />
          <Kpi label="উইথড্রর অপেক্ষায়" value={summary ? taka(summary.withdrawals_pending_amount) : '…'} sub={summary ? `${bn(summary.withdrawals_pending)}টা রিকোয়েস্ট →` : undefined} to="/admin/resellers/withdrawals" />
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <Tabs value={tab} onValueChange={(v) => { setParams(v === 'all' ? {} : { status: v }); setPage(1); setSelected(new Set()); }}>
              <TabsList>
                {TABS.map((s) => (
                  <TabsTrigger key={s} value={s} className="gap-1.5">
                    {s === 'all' ? 'সব' : STATUS_LABEL[s]}
                    <span className="text-xs opacity-70">{bn(s === 'all' ? summary?.total ?? '' : s === 'pending' ? pending?.applications ?? counts[s] ?? 0 : counts[s] ?? 0)}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-md border px-3 text-sm">
              <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="নাম, ফোন, ব্যবসার নাম…" aria-label="রিসেলার খুঁজুন" className="min-w-0 flex-1 bg-transparent outline-none" />
            </label>
            <Select value={plan} onValueChange={setPlan}><SelectTrigger className="h-10 w-[140px]" aria-label="প্ল্যান"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">প্ল্যান: সব</SelectItem><SelectItem value="premium">Premium</SelectItem><SelectItem value="free">Free</SelectItem></SelectContent></Select>
            <Select value={courier} onValueChange={setCourier}><SelectTrigger className="h-10 w-[160px]" aria-label="কুরিয়ার"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">কুরিয়ার: সব</SelectItem><SelectItem value="own">নিজের কুরিয়ার</SelectItem><SelectItem value="aziz">Aziz Bazar কুরিয়ার</SelectItem></SelectContent></Select>
            <Select value={risk} onValueChange={setRisk}><SelectTrigger className="h-10 w-[150px]" aria-label="ঝুঁকি"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">ঝুঁকি: সব</SelectItem><SelectItem value="high_return">উচ্চ রিটার্ন</SelectItem></SelectContent></Select>
            <Select value={sort} onValueChange={setSort}><SelectTrigger className="h-10 w-[190px]" aria-label="সাজান"><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="newest">সাজান: নতুন আগে</SelectItem><SelectItem value="sales">এই মাসের বিক্রি</SelectItem><SelectItem value="wallet">ওয়ালেট বেশি</SelectItem><SelectItem value="returns">রিটার্ন বেশি</SelectItem><SelectItem value="last_order">শেষ অর্ডার</SelectItem>
            </SelectContent></Select>
          </div>

          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-orange-200 bg-orange-50/60 px-3 py-2 text-sm">
              <strong>{bn(selected.size)} জন বাছাই করা</strong>
              <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ ids: [...selected], status: 'approved' })}>অনুমোদন দিন</Button>
              <Button size="sm" variant="outline" onClick={() => setMsgOpen(true)}>নোটিশ / SMS পাঠান</Button>
              <Button size="sm" variant="outline" className="border-red-200 text-red-700" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ ids: [...selected], status: 'suspended' })}>সাসপেন্ড</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>বাদ দিন</Button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-sm">
              <thead className="bg-muted/40 text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2.5"><Checkbox checked={allOnPage} onCheckedChange={(v) => setSelected((s) => { const n = new Set(s); rows.forEach((r) => (v ? n.add(r.id) : n.delete(r.id))); return n; })} aria-label="সব বাছাই" /></th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">রিসেলার</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">স্ট্যাটাস</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">এই মাসের বিক্রি</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">ডেলিভারি / রিটার্ন</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">ওয়ালেট</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">শেষ অর্ডার</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">প্ল্যান</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">কাজ</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && [0, 1, 2].map((i) => <tr key={i}><td colSpan={9} className="px-3 py-3"><Skeleton className="h-10 w-full" /></td></tr>)}
                {!isLoading && rows.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">কোনো রিসেলার পাওয়া যায়নি</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id} className="border-t align-top hover:bg-muted/20">
                    <td className="px-3 py-3"><Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} aria-label={`${r.business_name} বাছাই`} /></td>
                    <th scope="row" className="px-3 py-3 text-left font-normal">
                      <div className="flex items-center gap-2.5">
                        {r.avatar_url ? <img src={r.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" /> : <div className="grid h-9 w-9 place-items-center rounded-full bg-orange-100 font-bold text-orange-700" aria-hidden>{(r.business_name || r.full_name || '?').charAt(0)}</div>}
                        <div className="min-w-0">
                          <Link to={`/admin/resellers/${r.id}`} className="font-semibold text-foreground hover:underline">{r.business_name || r.full_name}</Link>
                          <div className="text-xs text-muted-foreground">{r.full_name} · {r.phone}{r.own_courier ? ' · নিজের কুরিয়ার' : ''}</div>
                        </div>
                      </div>
                    </th>
                    <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[r.status] ?? ''}`}>{STATUS_LABEL[r.status] ?? r.status}</span></td>
                    <td className="px-3 py-3">{r.month_orders ? <><strong>{taka(r.month_sales)}</strong><div className="text-xs text-muted-foreground">{bn(r.month_orders)}টা অর্ডার</div></> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-3">
                      <Rate value={r.delivered_rate} /> / <Rate value={r.return_rate} bad={r.risk === 'high_return'} />
                      {r.delivered_rate !== null && <div className="mt-1.5 h-1 w-24 rounded bg-muted"><div className={`h-1 rounded ${r.delivered_rate >= 80 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${r.delivered_rate}%` }} /></div>}
                    </td>
                    <td className="px-3 py-3"><strong>{taka(r.wallet_balance)}</strong>{(r.pending_balance > 0 || r.prepaid_balance > 0) && <div className="text-xs text-muted-foreground">{r.pending_balance > 0 ? `পেন্ডিং ${taka(r.pending_balance)}` : `প্রিপেইড ${taka(r.prepaid_balance)}`}</div>}</td>
                    <td className="px-3 py-3 text-muted-foreground">{r.last_order_at ? ago(r.last_order_at) : r.status === 'pending' ? `যোগ দিয়েছে ${ago(r.created_at)}` : '—'}</td>
                    <td className="px-3 py-3">{r.premium ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{r.plan}</span> : r.plan}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {r.risk === 'high_return' && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">উচ্চ রিটার্ন</span>}
                        {r.status === 'pending'
                          ? <Button size="sm" className="h-8 bg-emerald-700 hover:bg-emerald-800" onClick={() => setStatus.mutate({ ids: [r.id], status: 'approved' })}>অনুমোদন</Button>
                          : <Link to={`/admin/resellers/${r.id}`} className="font-semibold text-primary hover:underline">দেখুন →</Link>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2.5 text-sm text-muted-foreground">
            <span>{bn(list.length)} জনের {bn(list.length ? (page - 1) * size + 1 : 0)}–{bn(Math.min(page * size, list.length))}</span>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</Button>
              <span className="px-2">{bn(page)} / {bn(pages)}</span>
              <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>›</Button>
            </div>
          </div>
        </div>
      </div>

      <ResellerCreateDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={refresh} />

      <Dialog open={msgOpen} onOpenChange={setMsgOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{bn(selected.size)} জনকে নোটিশ পাঠান</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label htmlFor="msg-title">শিরোনাম</Label><Input id="msg-title" value={msg.title} onChange={(e) => setMsg({ ...msg, title: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="msg-body">মেসেজ</Label><Textarea id="msg-body" rows={4} value={msg.message} onChange={(e) => setMsg({ ...msg, message: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={msg.sms} onCheckedChange={(v) => setMsg({ ...msg, sms: v === true })} />SMS / WhatsApp-এও পাঠান</label>
            <p className="text-xs text-muted-foreground">নোটিশ রিসেলারের ড্যাশবোর্ডে দেখাবে।</p>
          </div>
          <DialogFooter><Button disabled={sendMsg.isPending || !msg.title.trim() || !msg.message.trim()} onClick={() => sendMsg.mutate()}>{sendMsg.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}পাঠান</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
