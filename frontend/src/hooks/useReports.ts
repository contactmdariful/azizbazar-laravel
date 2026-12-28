import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PNL_ORDER_SELECT, parseCourierRates, summarizePnl } from '@/lib/profitLoss';
export { fetchCourierRates };
import { statsFor, type CustomerStats } from '@/lib/customerList';

export interface DateRange {
  from: string; // ISO date
  to: string;
}

export function useSalesReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-sales', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .gte('created_at', range.from)
        .lte('created_at', range.to + 'T23:59:59')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

async function fetchCourierRates() {
  const { data } = await supabase.from('site_settings').select('value').eq('key', 'courier_cost_rates').maybeSingle();
  return parseCourierRates(data?.value);
}

export function useProfitLossReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-pnl', range],
    queryFn: async () => {
      const [ordersRes, incomesRes, expensesRes, rates] = await Promise.all([
        supabase
          .from('orders')
          .select(PNL_ORDER_SELECT)
          .gte('created_at', range.from)
          .lte('created_at', range.to + 'T23:59:59')
          .eq('is_deleted', false)
          .limit(10000),
        supabase
          .from('incomes')
          .select('amount, description, income_date, income_categories(name_en)')
          .gte('income_date', range.from)
          .lte('income_date', range.to),
        supabase
          .from('expenses')
          .select('amount, description, expense_date, expense_categories(name_en)')
          .gte('expense_date', range.from)
          .lte('expense_date', range.to),
        fetchCourierRates(),
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (incomesRes.error) throw incomesRes.error;
      if (expensesRes.error) throw expensesRes.error;

      const pnl = summarizePnl((ordersRes.data ?? []) as any, rates);
      const otherIncome = (incomesRes.data ?? []).reduce((s: number, i: any) => s + Number(i.amount || 0), 0);
      const totalExpenses = (expensesRes.data ?? []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
      const netProfit = pnl.netOrderProfit + otherIncome - totalExpenses;

      return {
        ...pnl,
        revenue: pnl.productRevenue - pnl.discount + pnl.customerDelivery,
        shippingRevenue: pnl.customerDelivery,
        discountTotal: pnl.discount,
        grossProfit: pnl.productProfit,
        otherIncome,
        totalExpenses,
        netProfit,
        incomes: incomesRes.data ?? [],
        expenses: expensesRes.data ?? [],
        orderCount: pnl.deliveredCount,
        rates,
      };
    },
  });
}

export function useStockReport() {
  return useQuery({
    queryKey: ['report-stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name_en, sku, price, cost_price, is_active, product_variants(stock, size:sizes(name), color:colors(name))')
        .eq('is_active', true)
        .order('name_en');
      if (error) throw error;

      return (data ?? []).map((p: any) => {
        const variants = p.product_variants || [];
        const totalStock = variants.reduce((s: number, v: any) => s + Number(v.stock || 0), 0);
        const variantLabels = variants
          .filter((v: any) => v.stock > 0)
          .map((v: any) => {
            const parts = [v.size?.name, v.color?.name].filter(Boolean);
            return parts.length > 0 ? `${parts.join('/')}:${v.stock}` : `${v.stock}`;
          })
          .join(', ');
        return {
          id: p.id,
          name: p.name_en,
          sku: p.sku || '-',
          price: p.price,
          cost_price: p.cost_price || 0,
          totalStock,
          sizes: variantLabels || '-',
          lowStock: totalStock <= 5,
        };
      });
    },
  });
}

export function useCustomerReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-customers', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('*')
        .eq('is_deleted', false)
        .gte('created_at', range.from)
        .lte('created_at', range.to + 'T23:59:59')
        .order('created_at', { ascending: false });
      if (error) throw error;
      // The counters stored on customers are not kept up to date; count the real orders.
      const { data: counted } = await supabase.functions.invoke('customer-lookup', { body: { action: 'stats' } });
      const stats = counted?.stats as Record<string, CustomerStats> | undefined;
      if (!stats) return data ?? [];
      return (data ?? []).map((c: any) => {
        const s = statsFor(c, stats);
        return { ...c, total_orders: s.orders, successful_orders: s.delivered, cancelled_orders: s.failed };
      });
    },
  });
}

export function useReturnsReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-returns', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(product_name, quantity, total)')
        .gte('created_at', range.from)
        .lte('created_at', range.to + 'T23:59:59')
        .eq('is_deleted', false)
        .in('status', ['returned', 'cancelled'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useExpenseReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-expenses', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, expense_categories(name_en)')
        .gte('expense_date', range.from)
        .lte('expense_date', range.to)
        .order('expense_date', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}
