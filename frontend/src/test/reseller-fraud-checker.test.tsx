import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ResellerFraudChecker from '@/components/reseller/ResellerFraudChecker';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
afterEach(cleanup);
beforeEach(() => invoke.mockReset());
const submit = (phone = '01700000000') => {
  fireEvent.change(screen.getByLabelText('Customer phone number'), { target: { value: phone } });
  fireEvent.click(screen.getByRole('button', { name: 'Check customer' }));
};
describe('reseller fraud checker', () => {
  it('rejects invalid numbers before making a request', () => {
    render(<ResellerFraudChecker />);
    submit('123');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid Bangladesh mobile number.');
    expect(invoke).not.toHaveBeenCalled();
  });
  it('normalizes numbers and displays courier totals', async () => {
    invoke.mockResolvedValue({ data: { success: true, phone: '01700000000', rating: 80, totalDeliveries: 10, successfulDeliveries: 8, failedDeliveries: 2, courierData: { pathao: { total: 10, success: 8, cancel: 2 } }, checkedAt: new Date().toISOString() }, error: null });
    render(<ResellerFraudChecker />);
    submit('+8801700000000');
    await screen.findByText('High delivery success');
    expect(invoke).toHaveBeenCalledWith('reseller-fraud-check', { body: { phone: '01700000000' } });
    expect(screen.getByText('pathao')).toBeInTheDocument();
    expect(screen.getAllByText('80%')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Customer phone number'), { target: { value: '01800000000' } });
    expect(screen.queryByText('pathao')).not.toBeInTheDocument();
  });
  it('shows no history without inventing a rating', async () => {
    invoke.mockResolvedValue({ data: { success: true, phone: '01700000000', rating: null, totalDeliveries: 0, courierData: {}, checkedAt: new Date().toISOString() }, error: null });
    render(<ResellerFraudChecker />);
    submit();
    await screen.findByText('No delivery history');
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
  });
  it('shows the server error and allows a fresh check', async () => {
    invoke.mockResolvedValue({ data: { success: false, message: 'Fraud Checker is unavailable.' }, error: null });
    render(<ResellerFraudChecker />);
    submit();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Fraud Checker is unavailable.'));
    expect(screen.getByRole('button', { name: 'Check customer' })).not.toBeDisabled();
  });
});