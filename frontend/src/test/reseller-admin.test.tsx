import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_NAV, isGroupActive, isNavItemActive } from '@/components/admin/adminNav';
import Resellers from '@/pages/admin/Resellers';
import ResellerManagement from '@/pages/admin/ResellerManagement';

vi.mock('@/hooks/usePendingResellersCount', () => ({ useResellerPendingCounts: () => ({ data: { applications: 5, withdrawals: 2 } }) }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[1] === 'summary'
      ? { total: 17, new_this_month: 2, pending: 5, active_this_month: 3, wallet_owed: 1200, pending_owed: 0, withdrawals_pending: 2, withdrawals_pending_amount: 900, status_counts: { approved: 12, pending: 5 }, open_tickets: 1 }
      : [{ id: 'reseller-1', full_name: 'Approved seller', business_name: 'Store', phone: '01234567890', email: 'seller@example.com', status: 'approved', wallet_balance: 0, pending_balance: 0, prepaid_balance: 0,
          avatar_url: null, own_courier: false, created_at: '2026-12-01T00:00:00Z', month_sales: 0, month_orders: 0, total_orders: 0, delivered_rate: null, return_rate: null, last_order_at: null, plan: 'Free', premium: false, risk: null }],
    isLoading: false,
  }),
}));
vi.mock('@/components/admin/AdminLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/admin/ResellerEditDialog', () => ({ default: () => null, callManageResellers: vi.fn() }));
vi.mock('@/components/admin/resellers/ResellerCreateDialog', () => ({ default: () => null }));
vi.mock('@/components/admin/AdminWithdrawals', () => ({ default: () => <div>Withdrawals surface</div> }));
vi.mock('@/components/admin/ResellerNotices', () => ({ default: () => <div>Notices surface</div> }));
vi.mock('@/components/admin/ResellerSettingsForm', () => ({ default: () => <div>Settings surface</div> }));
vi.mock('@/components/admin/ResellerTutorialManager', () => ({ default: () => <div>Tutorials surface</div> }));

afterEach(cleanup);

describe('admin reseller navigation', () => {
  it('opens All first, shows KPIs, and only application counts on Pending', () => {
    render(<MemoryRouter><Resellers /></MemoryRouter>);
    expect(screen.getByRole('tab', { name: /^All 17$/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /^Pending 5$/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('Total resellers')).toBeInTheDocument();
    expect(screen.getByText('Store')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Store' })).toHaveAttribute('href', '/admin/resellers/reseller-1');
    expect(screen.queryByText('Withdrawals surface')).not.toBeInTheDocument();
  });

  it('has its own Resellers group in the admin menu with every reseller page', () => {
    const group = ADMIN_NAV.find((g) => g.key === 'resellers')!;
    const items = group.items!;
    expect(items.map((i) => i.url)).toEqual([
      '/admin/resellers', '/admin/resellers/withdrawals', '/admin/resellers/support', '/admin/resellers/report', '/admin/resellers/subscriptions',
      '/admin/resellers/notices', '/admin/resellers/tutorials', '/admin/resellers/settings',
    ]);
    expect(items.find((i) => i.url === '/admin/resellers')!.badge).toBe('resellers');
    expect(items.find((i) => i.url === '/admin/resellers/withdrawals')!.badge).toBe('withdrawals');
    expect(items.find((i) => i.url === '/admin/resellers/support')!.badge).toBe('tickets');
    expect(isGroupActive(group, '/admin/resellers/withdrawals', '')).toBe(true);
    expect(items.filter((i) => isNavItemActive(i.url, '/admin/resellers/withdrawals', '', items)).map((i) => i.title)).toEqual(['Withdrawal Requests']);
  });

  it.each(['settings', 'withdrawals', 'notices', 'tutorials'] as const)('renders only the %s tool on its page', section => {
    render(<ResellerManagement section={section} />);
    const names = { settings: 'Settings surface', withdrawals: 'Withdrawals surface', notices: 'Notices surface', tutorials: 'Tutorials surface' };
    expect(screen.getByText(names[section])).toBeInTheDocument();
    Object.entries(names).filter(([key]) => key !== section).forEach(([, name]) => expect(screen.queryByText(name)).not.toBeInTheDocument());
  });
});