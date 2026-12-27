export interface ReportRow {
  id: string; order_number: string; status: string; created_at: string; customer_name: string;
  reseller_sale_amount: number | string | null; reseller_profit: number | string | null; reseller_customer_paid: number | string | null; reseller_advance_prepaid: number | string | null; courier_source: string | null;
}
const n = (v: unknown) => Number(v || 0);

/** Same as the website: profit credited on delivery plus a customer advance the reseller already holds. */
export const realProfit = (o: ReportRow) => n(o.reseller_profit) + (o.courier_source === 'reseller' ? 0 : n(o.reseller_customer_paid) - n(o.reseller_advance_prepaid));

export function reportTotals(rows: ReportRow[]) {
  const bad = (o: ReportRow) => o.status === 'cancelled' || o.status === 'returned';
  const done = rows.filter((o) => o.status === 'delivered');
  return {
    delivered: done.length,
    failed: rows.filter(bad).length,
    sales: rows.filter((o) => !bad(o)).reduce((s, o) => s + n(o.reseller_sale_amount), 0),
    profit: done.reduce((s, o) => s + realProfit(o), 0),
  };
}
