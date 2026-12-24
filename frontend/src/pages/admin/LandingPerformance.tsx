import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

interface LpStatsRow {
  id: string; title: string; slug: string; live: boolean; views: number; orders: number;
  cancelled: number; delivered: number; revenue: number; conversion: number | null; template: string | null;
}
interface LpTemplateStat {
  template_id: string | null; name: string; pages: number; views: number; orders: number; revenue: number; conversion: number | null;
}

const RANGES = [{ d: 7, label: '7 days' }, { d: 30, label: '30 days' }, { d: 90, label: '90 days' }, { d: 0, label: 'All time' }];
const taka = (n: number) => `৳${Math.round(n).toLocaleString()}`;

/** "Performance" — visits, orders and conversion for each landing page, matching Zabely's admin nav item of the same name. */
export default function LandingPerformance() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-landing-stats', days],
    queryFn: () => fn('stats', { days }) as Promise<{ days: number; pages: LpStatsRow[]; by_template: LpTemplateStat[] }>,
  });
  const rows = data?.pages ?? [];
  const byTemplate = data?.by_template ?? [];
  const sum = (k: 'views' | 'orders' | 'revenue') => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const views = sum('views'), orders = sum('orders');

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
                    <th className="p-3 text-right">Cancelled</th><th className="p-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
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
                    </tr>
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
    </AdminLayout>
  );
}
