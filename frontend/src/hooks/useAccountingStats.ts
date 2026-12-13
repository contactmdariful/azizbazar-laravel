import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PNL_ORDER_SELECT, summarizePnl } from '@/lib/profitLoss';
import { fetchCourierRates } from '@/hooks/useReports';
import { format, startOfMonth, endOfMonth, startOfDay, endOfDay } from 'date-fns';

export interface AccountingStats {
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  otherIncome: number;
  totalExpenses: number;
  netProfit: number;
  profitMargin: number;
  orderCount: number;
  expensesByCategory: { category: string; amount: number }[];
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export const useAccountingStats = (dateRange?: DateRange) => {
  const today = new Date();
  const defaultStartDate = format(startOfMonth(today), 'yyyy-MM-dd');
  const defaultEndDate = format(endOfMonth(today), 'yyyy-MM-dd');

  const startDate = dateRange?.startDate || defaultStartDate;
  const endDate = dateRange?.endDate || defaultEndDate;

  return useQuery({
    queryKey: ['accounting-stats', startDate, endDate],
    queryFn: async (): Promise<AccountingStats> => {
      const [{ data: orders, error: ordersError }, rates] = await Promise.all([
        supabase
          .from('orders')
          .select(PNL_ORDER_SELECT)
          .eq('is_deleted', false)
          .gte('created_at', `${startDate}T00:00:00`)
          .lte('created_at', `${endDate}T23:59:59`)
          .limit(10000),
        fetchCourierRates(),
      ]);
      if (ordersError) throw ordersError;
      const pnl = summarizePnl((orders ?? []) as any, rates);
      // Revenue = delivered product sales after discount; delivery fees offset courier costs, not profit.
      const totalRevenue = pnl.productRevenue - pnl.discount;
      const totalCost = totalRevenue - pnl.netOrderProfit;
      const grossProfit = totalRevenue - totalCost;

      // Fetch other income
      const { data: incomes, error: incomesError } = await supabase
        .from('incomes')
        .select('amount')
        .gte('income_date', startDate)
        .lte('income_date', endDate);

      if (incomesError) throw incomesError;

      const otherIncome = incomes?.reduce((sum, inc) => sum + (inc.amount || 0), 0) || 0;

      // Fetch expenses with categories
      const { data: expenses, error: expensesError } = await supabase
        .from('expenses')
        .select(`
          amount,
          category:expense_categories(name_en)
        `)
        .gte('expense_date', startDate)
        .lte('expense_date', endDate);

      if (expensesError) throw expensesError;

      const totalExpenses = expenses?.reduce((sum, exp) => sum + (exp.amount || 0), 0) || 0;

      // Group expenses by category
      const expenseMap = new Map<string, number>();
      expenses?.forEach((exp: any) => {
        const categoryName = exp.category?.name_en || 'Uncategorized';
        expenseMap.set(categoryName, (expenseMap.get(categoryName) || 0) + (exp.amount || 0));
      });

      const expensesByCategory = Array.from(expenseMap.entries()).map(([category, amount]) => ({
        category,
        amount,
      }));

      const netProfit = grossProfit + otherIncome - totalExpenses;
      const profitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

      return {
        totalRevenue,
        totalCost,
        grossProfit,
        otherIncome,
        totalExpenses,
        netProfit,
        profitMargin,
        orderCount: pnl.deliveredCount,
        expensesByCategory,
      };
    },
  });
};

// Hook for today's stats
export const useTodayStats = () => {
  const today = format(new Date(), 'yyyy-MM-dd');
  return useAccountingStats({ startDate: today, endDate: today });
};

// Hook for monthly trend data
export const useMonthlyProfitTrend = (months: number = 6) => {
  return useQuery({
    queryKey: ['monthly-profit-trend', months],
    queryFn: async () => {
      const trends: { month: string; revenue: number; cost: number; profit: number }[] = [];
      const today = new Date();
      const rates = await fetchCourierRates();

      for (let i = months - 1; i >= 0; i--) {
        const monthDate = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const monthStart = format(startOfMonth(monthDate), 'yyyy-MM-dd');
        const monthEnd = format(endOfMonth(monthDate), 'yyyy-MM-dd');
        const monthLabel = format(monthDate, 'MMM yyyy');

        const { data: orders } = await supabase
          .from('orders')
          .select(PNL_ORDER_SELECT)
          .eq('is_deleted', false)
          .gte('created_at', `${monthStart}T00:00:00`)
          .lte('created_at', `${monthEnd}T23:59:59`)
          .limit(10000);
        const pnl = summarizePnl((orders ?? []) as any, rates);
        const revenue = pnl.productRevenue - pnl.discount;
        const cost = revenue - pnl.netOrderProfit;

        trends.push({
          month: monthLabel,
          revenue,
          cost,
          profit: pnl.netOrderProfit,
        });
      }

      return trends;
    },
  });
};
