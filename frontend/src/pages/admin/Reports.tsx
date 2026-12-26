import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { getPresetRange } from '@/components/admin/reports/ReportDateFilter';
import type { DateRange } from '@/hooks/useReports';
import ProfitLossTab from '@/components/admin/reports/ProfitLossTab';
import SalesReportTab from '@/components/admin/reports/SalesReportTab';
import StockReportTab from '@/components/admin/reports/StockReportTab';
import CustomerReportTab from '@/components/admin/reports/CustomerReportTab';
import ReturnsReportTab from '@/components/admin/reports/ReturnsReportTab';
import ExpenseReportTab from '@/components/admin/reports/ExpenseReportTab';
import { REPORT_PAGES as items, DEFAULT_REPORT_TAB as DEFAULT_TAB } from '@/components/admin/reports/reportPages';

const Reports = () => {
  const [dateRange, setDateRange] = useState<DateRange>(getPresetRange('month'));
  const [params] = useSearchParams();
  // The pages are listed in the main sidebar (Analytics); this page only shows the one in ?tab=.
  const tab = items.some((t) => t.key === params.get('tab')) ? (params.get('tab') as string) : DEFAULT_TAB;
  const current = items.find((t) => t.key === tab)!;

  return (
    <AdminLayout>
      <AdminPageHeader title={current.label} description={current.hint} />
      <main className="min-w-0">
        {tab === 'pnl' && <ProfitLossTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'sales' && <SalesReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'stock' && <StockReportTab />}
        {tab === 'customers' && <CustomerReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'returns' && <ReturnsReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'expenses' && <ExpenseReportTab dateRange={dateRange} onDateChange={setDateRange} />}
      </main>
    </AdminLayout>
  );
};

export default Reports;
