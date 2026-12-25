import { useState, Fragment } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Loader2, FlaskConical, Sparkles } from 'lucide-react';
import { flattenTree } from '@/components/landing-pages/blockTree';
import type { Block } from '@/components/landing-pages/types';
import { abVerdict } from '@/components/landing-pages/abConfidence';

// Same hero-field whitelist LandingPageBuilder.tsx uses for its "Rewrite with AI" bar (kept as a
// small local constant here rather than importing the whole Builder module just for this map).
const HERO_AI_FIELDS = ['eyebrow', 'heading', 'subheading', 'ctaText'];

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

async function aiFn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-ai', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

interface LpAbVariantStat { views: number; orders: number; revenue: number; conversion: number | null; }
interface LpAbTest {
  id: string; split_percent: number; status: 'draft' | 'running' | 'stopped';
  page_b: { id: string; title: string; slug: string } | null;
  a: LpAbVariantStat; b: LpAbVariantStat;
}
interface LpStatsRow {
  id: string; title: string; slug: string; live: boolean; views: number; orders: number;
  cancelled: number; delivered: number; revenue: number; conversion: number | null; template: string | null;
  ab_test: LpAbTest | null;
}
interface LpTemplateStat {
  template_id: string | null; name: string; pages: number; views: number; orders: number; revenue: number; conversion: number | null;
}

const RANGES = [{ d: 7, label: '7 days' }, { d: 30, label: '30 days' }, { d: 90, label: '90 days' }, { d: 0, label: 'All time' }];
const taka = (n: number) => `৳${Math.round(n).toLocaleString()}`;

/** "Performance" — visits, orders and conversion for each landing page, matching Zabely's admin nav item of the same name. */
export default function LandingPerformance() {
  const [days, setDays] = useState(30);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-landing-stats', days],
    queryFn: () => fn('stats', { days }) as Promise<{ days: number; pages: LpStatsRow[]; by_template: LpTemplateStat[] }>,
  });
  const rows = data?.pages ?? [];
  const byTemplate = data?.by_template ?? [];
  const sum = (k: 'views' | 'orders' | 'revenue') => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const views = sum('views'), orders = sum('orders');
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-landing-stats'] });

  const [abDialogFor, setAbDialogFor] = useState<LpStatsRow | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: allPages } = useQuery({
    queryKey: ['admin-landing-pages-for-ab'],
    queryFn: () => fn('list') as Promise<{ pages: { id: string; title: string; slug: string }[] }>,
    enabled: !!abDialogFor,
  });

  const startStop = async (row: LpStatsRow, action: 'ab_test_start' | 'ab_test_stop' | 'ab_test_delete') => {
    setBusy(true);
    try { await fn(action, { page_a_id: row.id }); refresh(); } finally { setBusy(false); }
  };

  return (
    <AdminLayout>
      <AdminPageHeader title="Landing page performance" description="Visits and orders that came through each page. Cancelled orders are counted separately and left out of revenue.">
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <Button key={r.d} size="sm" variant={days === r.d ? 'default' : 'outline'} onClick={() => setDays(r.d)}>{r.label}</Button>
          ))}
        </div>
      </AdminPageHeader>
      {isLoading ? (
        <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin" />
      ) : error ? (
        <p className="text-destructive">{(error as Error).message}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {([
              ['Visits', views.toLocaleString()],
              ['Orders', orders.toLocaleString()],
              ['Conversion', views ? `${((orders / views) * 100).toFixed(1)}%` : '-'],
              ['Revenue', taka(sum('revenue'))],
            ] as const).map(([k, v]) => (
              <Card key={k}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="text-xl font-bold">{v}</p></CardContent></Card>
            ))}
          </div>

          {rows.length === 0 ? (
            <Card><CardContent className="py-10 text-center text-muted-foreground">No landing pages yet.</CardContent></Card>
          ) : (
            <Card className="mb-4"><CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="p-3">Page</th><th className="p-3 text-right">Visits</th><th className="p-3 text-right">Orders</th>
                    <th className="p-3 text-right">Conversion</th><th className="p-3 text-right">Delivered</th>
                    <th className="p-3 text-right">Cancelled</th><th className="p-3 text-right">Revenue</th><th className="p-3">A/B test</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Fragment key={r.id}>
                      <tr className="border-b last:border-0">
                        <td className="p-3">
                          <p className="font-medium">{r.title}</p>
                          <p className="text-xs text-muted-foreground">/lp/{r.slug}{r.live ? '' : ' · not live'}{r.template ? ` · ${r.template}` : ''}</p>
                        </td>
                        <td className="p-3 text-right">{r.views}</td>
                        <td className="p-3 text-right">{r.orders}</td>
                        <td className="p-3 text-right">{r.conversion != null ? `${r.conversion}%` : '-'}</td>
                        <td className="p-3 text-right">{r.delivered}</td>
                        <td className="p-3 text-right">{r.cancelled}</td>
                        <td className="p-3 text-right font-medium">{taka(r.revenue)}</td>
                        <td className="p-3">
                          {!r.ab_test ? (
                            <Button size="sm" variant="outline" onClick={() => setAbDialogFor(r)}><FlaskConical className="mr-1 h-3.5 w-3.5" />Set up</Button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Badge variant={r.ab_test.status === 'running' ? 'default' : r.ab_test.status === 'stopped' ? 'secondary' : 'outline'}>
                                {r.ab_test.status === 'running' ? 'Running' : r.ab_test.status === 'stopped' ? 'Stopped' : 'Draft'}
                              </Badge>
                              <span className="text-xs text-muted-foreground">vs {r.ab_test.page_b?.title ?? 'deleted page'} ({r.ab_test.split_percent}% B)</span>
                              {r.ab_test.status === 'running' ? (
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => startStop(r, 'ab_test_stop')}>Stop</Button>
                              ) : (
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => startStop(r, 'ab_test_start')}>Start</Button>
                              )}
                              <Button size="sm" variant="ghost" onClick={() => setAbDialogFor(r)}>Edit</Button>
                              <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => startStop(r, 'ab_test_delete')}>Delete</Button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {r.ab_test && (() => {
                        const v = abVerdict(r.ab_test.a.orders, r.ab_test.a.views, r.ab_test.b.orders, r.ab_test.b.views);
                        const leaderLabel = v.leading === 'a' ? `A — ${r.title}` : v.leading === 'b' ? `B — ${r.ab_test.page_b?.title ?? '—'}` : null;
                        return (
                        <tr className="border-b bg-muted/30 last:border-0">
                          <td colSpan={8} className="p-3">
                            <div className="grid grid-cols-2 gap-3 text-xs sm:max-w-md">
                              <div className={`rounded-md border bg-background p-2 ${v.hasWinner && v.leading === 'a' ? 'border-green-600' : ''}`}>
                                <p className="mb-1 font-medium">A — {r.title}</p>
                                <p>Visits: {r.ab_test.a.views} · Orders: {r.ab_test.a.orders} · Conv: {r.ab_test.a.conversion != null ? `${r.ab_test.a.conversion}%` : '-'} · {taka(r.ab_test.a.revenue)}</p>
                              </div>
                              <div className={`rounded-md border bg-background p-2 ${v.hasWinner && v.leading === 'b' ? 'border-green-600' : ''}`}>
                                <p className="mb-1 font-medium">B — {r.ab_test.page_b?.title ?? '—'}</p>
                                <p>Visits: {r.ab_test.b.views} · Orders: {r.ab_test.b.orders} · Conv: {r.ab_test.b.conversion != null ? `${r.ab_test.b.conversion}%` : '-'} · {taka(r.ab_test.b.revenue)}</p>
                              </div>
                            </div>
                            <p className="mt-2 text-xs sm:max-w-md">
                              {!v.enoughData ? (
                                <span className="text-muted-foreground">যথেষ্ট ডেটা এখনো নেই — প্রতিটা ভ্যারিয়েন্টে অন্তত ১০০ ভিজিট আর মোট অন্তত ১০টা অর্ডার লাগবে।</span>
                              ) : v.hasWinner && leaderLabel ? (
                                <span className="font-medium text-green-700">{leaderLabel} জিতেছে, {v.confidence}% কনফিডেন্সে। টেস্ট বন্ধ করে বিজয়ী পেজটা অ্যাডে রাখতে পারেন।</span>
                              ) : (
                                <span className="text-muted-foreground">এখনো স্পষ্ট বিজয়ী নেই ({v.confidence}% কনফিডেন্স; নিরাপদ মানদণ্ড ৯৫%)। টেস্ট চালিয়ে যান।</span>
                              )}
                            </p>
                          </td>
                        </tr>
                        );
                      })()}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </CardContent></Card>
          )}

          {byTemplate.length > 0 && (
            <Card><CardContent className="overflow-x-auto p-0">
              <div className="border-b p-3 text-sm font-semibold">By template</div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="p-3">Template</th><th className="p-3 text-right">Pages</th><th className="p-3 text-right">Visits</th>
                    <th className="p-3 text-right">Orders</th><th className="p-3 text-right">Conversion</th><th className="p-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {byTemplate.map((t) => (
                    <tr key={t.template_id ?? 'custom'} className="border-b last:border-0">
                      <td className="p-3">{t.name}</td>
                      <td className="p-3 text-right">{t.pages}</td>
                      <td className="p-3 text-right">{t.views}</td>
                      <td className="p-3 text-right">{t.orders}</td>
                      <td className="p-3 text-right">{t.conversion != null ? `${t.conversion}%` : '-'}</td>
                      <td className="p-3 text-right font-medium">{taka(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent></Card>
          )}
          <p className="mt-3 text-xs text-muted-foreground">The 7, 30 and 90 day views use the daily visit log; "All time" also includes older visits.</p>
        </>
      )}

      <AbTestDialog
        row={abDialogFor}
        otherPages={(allPages?.pages ?? []).filter((p) => p.id !== abDialogFor?.id)}
        onClose={() => setAbDialogFor(null)}
        onSaved={() => { setAbDialogFor(null); refresh(); }}
      />
    </AdminLayout>
  );
}

/** Set up or edit page A's A/B test: which page is B, and what share of visitors see it. */
export function AbTestDialog({ row, otherPages, onClose, onSaved }: {
  row: LpStatsRow | null; otherPages: { id: string; title: string; slug: string }[]; onClose: () => void; onSaved: () => void;
}) {
  const [pageB, setPageB] = useState(row?.ab_test?.page_b?.id ?? '');
  const [split, setSplit] = useState(row?.ab_test?.split_percent ?? 50);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Re-seed the form whenever a different row's dialog opens.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (row && row.id !== openedFor) {
    setOpenedFor(row.id); setPageB(row.ab_test?.page_b?.id ?? ''); setSplit(row.ab_test?.split_percent ?? 50); setErr('');
  }

  const save = async () => {
    if (!row) return;
    if (!pageB) { setErr('Pick page B to test against'); return; }
    setSaving(true); setErr('');
    try {
      await fn('ab_test_save', { page_a_id: row.id, page_b_id: pageB, split_percent: split });
      onSaved();
    } catch (e: any) {
      setErr(e?.message || 'Could not save the test');
    } finally { setSaving(false); }
  };

  // AI-suggested variant (ধাপ ৭/Phase 7) — one click builds page B by duplicating page A, then
  // asking the AI builder's existing budget-gated `rewrite` action (the same one the per-block
  // "Rewrite with AI" bar uses) for a different headline/hook for the hero block only. The model
  // never touches anything but those four plain-text fields; everything else (images, order form,
  // trust badges, pricing) is copied verbatim via the existing `duplicate` action. Saves the test
  // and closes, same as a manual "pick page B and Save" would.
  const aiVariant = async () => {
    if (!row) return;
    setAiBusy(true); setErr('');
    try {
      const { page } = await fn('get', { id: row.id });
      const tree: Block[] = Array.isArray(page?.tree) ? page.tree : [];
      const hero = flattenTree(tree).find((b) => b.type === 'hero');
      if (!hero) { setErr('এই পেজে কোনো হিরো ব্লক নেই, তাই AI দিয়ে ভ্যারিয়েন্ট বানানো যাচ্ছে না — একটা পেজ নিজে ডুপ্লিকেট করে বেছে নিন'); return; }
      const fields: Record<string, string> = {};
      for (const k of HERO_AI_FIELDS) { const v = (hero.props as any)[k]; if (typeof v === 'string' && v.trim()) fields[k] = v; }
      if (!Object.keys(fields).length) { setErr('হিরো ব্লকে পুনর্লিখনের মতো কোনো লেখা নেই'); return; }
      const { fields: rewritten } = await aiFn('rewrite', {
        fields,
        instruction: 'এটাকে A/B টেস্টের জন্য একটা ভিন্ন হুক/এ্যাঙ্গেল দিয়ে লেখো — একই পণ্যের তথ্য রেখে, কিন্তু হেডলাইনের দিক ভিন্ন করো (যেমন একটায় মূল্য-ছাড় জোর দিলে অন্যটায় গুণগত মান বা নিশ্চয়তায় জোর দাও)। নতুন কোনো সংখ্যা বা দাবি যোগ কোরো না।',
      });
      const dup = await fn('duplicate', { id: row.id, title: `${row.title} (AI ভ্যারিয়েন্ট)` });
      const newTree = (Array.isArray(dup.page?.tree) ? dup.page.tree : JSON.parse(JSON.stringify(tree))).map((b: Block) =>
        b.id === hero.id ? { ...b, props: { ...b.props, ...rewritten } } : b);
      await fn('update', { id: dup.page.id, tree: newTree });
      await fn('ab_test_save', { page_a_id: row.id, page_b_id: dup.page.id, split_percent: split });
      onSaved();
    } catch (e: any) {
      setErr(e?.message || 'AI দিয়ে ভ্যারিয়েন্ট বানানো যায়নি');
    } finally { setAiBusy(false); }
  };

  return (
    <Dialog open={!!row} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>A/B test — {row?.title}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-muted-foreground">
            Visitors to <span className="font-medium">/lp/{row?.slug}</span> (page A) will sometimes see another page's content instead (page B), at the same URL.
          </p>
          <div className="space-y-1.5">
            <Label>Page B</Label>
            <Select value={pageB} onValueChange={setPageB}>
              <SelectTrigger><SelectValue placeholder="Pick a page to test against" /></SelectTrigger>
              <SelectContent>
                {otherPages.map((p) => <SelectItem key={p.id} value={p.id}>{p.title} (/lp/{p.slug})</SelectItem>)}
              </SelectContent>
            </Select>
            {!row?.ab_test && (
              <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={aiBusy || saving} onClick={aiVariant}>
                {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                AI দিয়ে নতুন ভ্যারিয়েন্ট বানাও (ভিন্ন হেডলাইন)
              </Button>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Traffic shown page B</Label>
            <div className="flex items-center gap-2">
              <Input type="number" min={0} max={100} value={split} onChange={(e) => setSplit(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="w-24" />
              <span className="text-sm text-muted-foreground">% of visitors (the rest keep seeing A)</span>
            </div>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <p className="text-xs text-muted-foreground">Add <code>?ab=off</code> to the page's URL to always preview page A, regardless of the test.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
