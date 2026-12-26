/** The report pages: one list for the sidebar (Analytics) and for the Reports page itself. Keys are the ?tab= values. */
export interface ReportPage { key: string; label: string; hint: string }

export const REPORT_GROUPS: { title: string; items: ReportPage[] }[] = [
  { title: 'Money', items: [
    { key: 'pnl', label: 'Profit & Loss', hint: 'Every cost, by day / week / month' },
    { key: 'expenses', label: 'Expenses', hint: 'Where money goes' },
  ] },
  { title: 'Orders & stock', items: [
    { key: 'sales', label: 'Sales', hint: 'Orders and products sold' },
    { key: 'returns', label: 'Returns', hint: 'Parcels that came back' },
    { key: 'stock', label: 'Stock', hint: 'What is on the shelf' },
  ] },
  { title: 'Customers', items: [
    { key: 'customers', label: 'Customers', hint: 'Who buys' },
  ] },
];

export const REPORT_PAGES: ReportPage[] = REPORT_GROUPS.flatMap((g) => g.items);
export const DEFAULT_REPORT_TAB = 'pnl';
