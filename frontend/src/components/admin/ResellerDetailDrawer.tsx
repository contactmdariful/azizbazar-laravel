import { useQuery } from '@tanstack/react-query';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { callManageResellers } from './ResellerEditDialog';

type Detail = {
  reseller: { id: string; full_name: string; business_name: string; phone: string; email: string | null; status: string; wallet_balance: string | number; pending_balance: string | number; total_withdrawn: string | number; prepaid_balance: string | number };
  subscription: { status: string; price: string | number | null; current_period_end: string | null; auto_renew: boolean | number } | null;
  plan: { name: string; price: string | number; billing_period_days: number } | null;
  orders: { count: number; total_sales: number; total_profit: number };
  landing_pages: { total: number; published: number };
  withdrawals: { total_count: number; pending_count: number; pending_amount: number; completed_amount: number };
};

/**
 * Admin's single-place view of everything about one reseller -- subscription, order volume,
 * landing pages, withdrawal history, wallet figures -- so admin doesn't have to hunt across the
 * Orders page, the Subscriptions tab and the Withdrawals tab separately to answer "what's going on
 * with this reseller". Every figure here is a real aggregate pulled from the owning tables
 * (ManageResellers::detail), never invented or estimated.
 */
export default function ResellerDetailDrawer({ resellerId, onOpenChange }: { resellerId: string | null; onOpenChange: (open: boolean) => void }) {
  const { data, isLoading } = useQuery<Detail>({
    queryKey: ['admin-reseller-detail', resellerId],
    enabled: !!resellerId,
    queryFn: async () => (await callManageResellers({ action: 'detail', reseller_id: resellerId })),
  });

  return (
    <Sheet open={!!resellerId} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader><SheetTitle>{data?.reseller?.full_name || 'Reseller details'}</SheetTitle></SheetHeader>
        {isLoading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>}
        {/* Guard on resellerId too, not just `data`: the query is only meant to run once a
         * reseller is actually selected (enabled: !!resellerId); without this guard a stray/mocked
         * query result (e.g. in a test that mocks useQuery globally) would try to render this
         * reseller's fields even while the drawer is closed and no reseller is selected. */}
        {resellerId && data && (
          <div className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Profile</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p className="font-medium">{data.reseller.business_name}</p>
                <p className="text-muted-foreground">{data.reseller.phone} · {data.reseller.email || '—'}</p>
                <Badge className="capitalize">{data.reseller.status}</Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Subscription</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p className="font-medium">{data.plan?.name || 'Free'}</p>
                {data.subscription && (
                  <>
                    <Badge variant={data.subscription.status === 'active' ? 'default' : 'secondary'} className="capitalize">{data.subscription.status}</Badge>
                    {data.plan && Number(data.plan.billing_period_days) > 0 && (
                      <p className="text-muted-foreground">৳{Number(data.subscription.price ?? data.plan.price).toFixed(0)} / {data.plan.billing_period_days} days</p>
                    )}
                    {data.subscription.current_period_end && <p className="text-muted-foreground">Expires: {new Date(data.subscription.current_period_end).toLocaleDateString()}</p>}
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Orders</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>Total orders: <span className="font-semibold">{data.orders.count}</span></p>
                <p>Total sales: <span className="font-semibold">৳{data.orders.total_sales.toFixed(0)}</span></p>
                <p>Total profit: <span className="font-semibold">৳{data.orders.total_profit.toFixed(0)}</span></p>
                <Link to="/admin/orders" className="text-xs text-primary underline">See all orders</Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Landing pages</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>Total:  <span className="font-semibold">{data.landing_pages.total}</span> · Published: <span className="font-semibold">{data.landing_pages.published}</span></p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Wallet and withdrawals</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>Wallet balance: <span className="font-semibold">৳{Number(data.reseller.wallet_balance).toFixed(0)}</span></p>
                <p>Pending balance: <span className="font-semibold">৳{Number(data.reseller.pending_balance).toFixed(0)}</span></p>
                <p>Prepaid balance: <span className="font-semibold">৳{Number(data.reseller.prepaid_balance).toFixed(0)}</span></p>
                <p>Total withdrawn: <span className="font-semibold">৳{Number(data.reseller.total_withdrawn).toFixed(0)}</span></p>
                {data.withdrawals.pending_count > 0 && <p className="text-amber-600">Pending withdrawal requests:  {data.withdrawals.pending_count}, ৳{data.withdrawals.pending_amount.toFixed(0)}</p>}
                <Link to="/admin/resellers/withdrawals" className="text-xs text-primary underline">See all withdrawals</Link>
              </CardContent>
            </Card>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
