import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ResellerDashboard from '@/pages/reseller/ResellerDashboard';
import { hasUnverifiedContacts, isProfileComplete } from '@/components/reseller/reseller-utils';

const { reseller, createOrder, requestWithdrawal } = vi.hoisted(() => ({
  reseller: { id: 'r1', user_id: 'u1', status: 'approved', full_name: 'Seller', business_name: 'Shop', phone_verified_at: null, email_verified_at: null, avatar_url: null, address: '' },
  createOrder: vi.fn(), requestWithdrawal: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, isLoading: false, signOut: vi.fn() }) }));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: reseller, isLoading: false }), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/components/reseller/ResellerNewOrder', () => ({ default: () => <button onClick={createOrder}>Submit order</button> }));
vi.mock('@/components/reseller/ResellerWallet', () => ({ default: () => <button onClick={requestWithdrawal}>Request withdrawal</button> }));
vi.mock('@/components/reseller/ResellerCatalog', () => ({ default: () => null }));
vi.mock('@/components/reseller/ResellerOrders', () => ({ default: () => null }));
vi.mock('@/components/reseller/ResellerOverview', () => ({ default: () => null }));
vi.mock('@/components/reseller/ResellerReports', () => ({ default: () => null }));
vi.mock('@/components/reseller/ResellerFraudChecker', () => ({ default: () => null }));
vi.mock('@/components/reseller/ResellerAccount', () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('optional reseller contact verification', () => {
  it('does not make an otherwise complete profile incomplete', () => {
    expect(isProfileComplete({ ...reseller, avatar_url: 'photo.jpg', address: 'Dhaka' })).toBe(true);
  });
  it.each([
    [null, null, true], ['verified', null, true], [null, 'verified', true], ['verified', 'verified', false],
  ])('flags contact risk for phone=%s email=%s', (phone, email, expected) => {
    expect(hasUnverifiedContacts({ phone_verified_at: phone, email_verified_at: email })).toBe(expected);
  });
  it('lets an unverified approved reseller reach order submission', () => {
    render(<MemoryRouter initialEntries={['/reseller/dashboard?section=new-order']}><ResellerDashboard /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Submit order' }));
    expect(createOrder).toHaveBeenCalledOnce();
  });
  it('lets an unverified approved reseller reach withdrawal requests', () => {
    render(<MemoryRouter initialEntries={['/reseller/dashboard?section=wallet']}><ResellerDashboard /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Request withdrawal' }));
    expect(requestWithdrawal).toHaveBeenCalledOnce();
  });
});