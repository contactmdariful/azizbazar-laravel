import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export interface FunnelStep {
  key: string;
  label: string;
  value: number;
}

const Bar = ({ pct }: { pct: number }) => (
  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} />
  </div>
);

/**
 * Checkout started -> placed -> confirmed -> delivered, each step as a share of the first.
 * Ported from Zabely's admin Dashboard (components/admin/dashboard/DashboardPanels.tsx `OrderFunnel`),
 * but derived from the period's own status counts (no `confirmed_at` column here) rather than a
 * separate analytics query -- `steps` is built by the caller from data it already has on hand.
 */
export function OrderFunnelCard({ steps, loading, periodLabel }: { steps: FunnelStep[]; loading: boolean; periodLabel: string }) {
  const top = steps[0]?.value || 0;
  return (
    <Card className="h-full">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <CardTitle className="text-base">Order Funnel</CardTitle>
        <p className="text-xs text-muted-foreground">{periodLabel}</p>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0 sm:p-6 sm:pt-0">
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : top === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No orders in this period</p>
        ) : (
          steps.map((s, i) => {
            const pct = top ? Math.round((s.value / top) * 100) : 0;
            const prev = i > 0 ? steps[i - 1].value : 0;
            return (
              <div key={s.key} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>{s.label}</span>
                  <span className="tabular-nums">
                    <span className="font-semibold">{s.value.toLocaleString()}</span>
                    <span className="ml-1.5 text-xs text-muted-foreground">{pct}%</span>
                  </span>
                </div>
                <Bar pct={pct} />
                {i > 0 && prev > 0 && <p className="text-[11px] text-muted-foreground">{Math.round((s.value / prev) * 100)}% of previous step</p>}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
