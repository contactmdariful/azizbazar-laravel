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
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({ data: queryKey[1] === 'total-count' ? 17 : [{ id: 'reseller-1', full_name: 'Approved seller', business_name: 'Store', phone: '01234567890', email: 'seller@example.com', status: 'approved', wallet_balance: 0 }], isLoading: false }),
}));
vi.mock('@/components/admin/AdminLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/admin/ResellerEditDialog', () => ({ default: () => null, callManageResellers: vi.fn() }));
vi.mock('@/components/admin/AdminWithdrawals', () => ({ default: () => <div>Withdrawals surface</div> }));
vi.mock('@/components/admin/ResellerNotices', () => ({ default: () => <div>Notices surface</div> }));
vi.mock('@/components/admin/ResellerSettingsForm', () => ({ default: () => <div>Settings surface</div> }));
vi.mock('@/components/admin/ResellerTutorialManager', () => ({ default: () => <div>Tutorials surface</div> }));

afterEach(cleanup);

describe('admin reseller navigation', () => {
  it('opens All first and shows only application counts on Pending', () => {
    render(<MemoryRouter><Resellers /></MemoryRouter>);
    expect(screen.getByRole('tab', { name: /^all$/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /^pending 5$/i })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('17')).toBeInTheDocument();
    expect(screen.getByText('Approved seller')).toBeInTheDocument();
    expect(screen.queryByText('Settings surface')).not.toBeInTheDocument();
    expect(screen.queryByText('Withdrawals surface')).not.toBeInTheDocument();
    expect(screen.queryByText('Notices surface')).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^pending 5$/i }), { button: 0, ctrlKey: false });
    expect(screen.getByRole('tab', { name: /^pending 5$/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('has its own Resellers group in the admin menu with every reseller page', () => {
    const group = ADMIN_NAV.find((g) => g.key === 'resellers')!;
    const items = group.items!;
    expect(items.map((i) => i.url)).toEqual([
      '/admin/resellers', '/admin/resellers/withdrawals', '/admin/resellers/subscriptions',
      '/admin/resellers/notices', '/admin/resellers/tutorials', '/admin/resellers/settings',
    ]);
    expect(items.find((i) => i.url === '/admin/resellers')!.badge).toBe('resellers');
    expect(items.find((i) => i.url === '/admin/resellers/withdrawals')!.badge).toBe('withdrawals');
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