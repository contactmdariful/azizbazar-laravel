import { cn } from '@/lib/utils';

// Combined "Money & profit" per-order breakdown (Zabely UI-parity pass, Dec 2026).
// Used by both the desktop Orders table and the mobile OrderCardView, so the two
// views can never drift apart on wording, rounding or color.
//
// `money` comes from the backend's OrderFinance service — all figures use real order
// columns where known (courier_delivery_charge/courier_return_charge, order_items.cost_price)
// and fall back to a configurable zone-estimate only when the real value isn't known yet
// (courier_estimated: true), or a configurable COD-fee percentage (Aziz Bazar has no stored
// per-order COD-charge column, unlike Zabely).
export type OrderMoney = {
  items: number;
  delivery: number;
  cost: number;
  courier: number;
  courier_estimated: boolean;
  cod_fee: number;
  /** Reseller orders: the reseller's profit, paid out to them. */
  reseller?: number;
  profit: number | null;
  expected: boolean;
};

export const formatMoneyTk = (n: number) => `৳${Math.round(n).toLocaleString('en-US')}`;

export function OrderMoneyBreakdown({ money, className }: { money: OrderMoney | null | undefined; className?: string }) {
  if (!money) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className={cn('text-xs space-y-0.5 min-w-[150px]', className)}>
      <div className="flex justify-between gap-2"><span className="text-muted-foreground">Items</span><span>{formatMoneyTk(money.items)}</span></div>
      <div className="flex justify-between gap-2"><span className="text-muted-foreground">Delivery</span><span>{money.delivery > 0 ? formatMoneyTk(money.delivery) : 'Free'}</span></div>
      {money.cost > 0 && (
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">Cost</span><span className="text-red-600 dark:text-red-400">-{formatMoneyTk(money.cost)}</span></div>
      )}
      {money.courier > 0 && (
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Courier{money.courier_estimated ? '*' : ''}</span>
          <span className="text-red-600 dark:text-red-400">-{formatMoneyTk(money.courier)}</span>
        </div>
      )}
      {money.cod_fee > 0 && (
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">COD fee*</span><span className="text-red-600 dark:text-red-400">-{formatMoneyTk(money.cod_fee)}</span></div>
      )}
      {(money.reseller ?? 0) > 0 && (
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">Reseller</span><span className="text-red-600 dark:text-red-400">-{formatMoneyTk(money.reseller ?? 0)}</span></div>
      )}
      <div className="flex justify-between gap-2 font-semibold pt-0.5 border-t">
        <span>{money.profit === null ? '—' : money.expected ? 'Exp. profit' : 'Profit'}</span>
        {money.profit === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className={money.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
            {formatMoneyTk(money.profit)}
          </span>
        )}
      </div>
      {money.courier_estimated && <div className="text-[10px] text-muted-foreground italic">*estimated</div>}
    </div>
  );
}
