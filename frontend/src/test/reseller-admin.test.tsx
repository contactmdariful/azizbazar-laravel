import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ResellerAdminMenu from '@/components/admin/ResellerAdminMenu';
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

  it('opens the submenu on a child page and counts withdrawals separately', () => {
    render(<MemoryRouter initialEntries={['/admin/resellers/withdrawals']}><ResellerAdminMenu /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Resellers 7 pending' })).toHaveAttribute('href', '/admin/resellers');
    expect(screen.getByRole('link', { name: 'Withdrawal Requests 2 pending' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Reseller Settings' })).toHaveAttribute('href', '/admin/resellers/settings');
    expect(screen.getByRole('link', { name: 'Reseller Notice Board' })).toHaveAttribute('href', '/admin/resellers/notices');
    expect(screen.getByRole('link', { name: 'Tutorials' })).toHaveAttribute('href', '/admin/resellers/tutorials');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse reseller menu' }));
    expect(screen.queryByRole('link', { name: 'Reseller Settings' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expand reseller menu' }));
    expect(screen.getByRole('link', { name: 'Reseller Settings' })).toBeInTheDocument();
  });

  it.each(['settings', 'withdrawals', 'notices', 'tutorials'] as const)('renders only the %s tool on its page', section => {
    render(<ResellerManagement section={section} />);
    const names = { settings: 'Settings surface', withdrawals: 'Withdrawals surface', notices: 'Notices surface', tutorials: 'Tutorials surface' };
    expect(screen.getByText(names[section])).toBeInTheDocument();
    Object.entries(names).filter(([key]) => key !== section).forEach(([, name]) => expect(screen.queryByText(name)).not.toBeInTheDocument());
  });
});