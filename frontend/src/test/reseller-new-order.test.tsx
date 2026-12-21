import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ResellerNewOrder from '@/components/reseller/ResellerNewOrder';
import { ResellerCartProvider } from '@/contexts/ResellerCartContext';

const product = {
  id: 'product-1', name_en: 'Blue cotton shirt', price: 500, reseller_price: 300, suggested_selling_price: null,
  images: ['/demo-products/boys-blue-tshirt.jpg'],
  variants: [{ id: 'variant-1', stock: 5, sizes: { name: 'M' }, colors: { name: 'Blue' } }],
};

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === 'reseller-order-products' ? [product] : 10,
    isLoading: false, isError: false, refetch: vi.fn(),
  }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/hooks/useSettings', () => ({ useShippingRates: () => ({ data: { inside_dhaka: 60, outside_dhaka: 120 } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

afterEach(() => { cleanup(); localStorage.clear(); });

describe('Reseller new order selection', () => {
  it('searches products, adds the selected product, adjusts quantity and removes it', () => {
    render(<ResellerCartProvider><ResellerNewOrder /></ResellerCartProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Add products' }));
    const search = screen.getByRole('textbox', { name: 'Search products' });
    fireEvent.change(search, { target: { value: 'missing' } });
    expect(screen.queryByRole('button', { name: 'Add Blue cotton shirt' })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'cotton blue' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Blue cotton shirt' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Blue cotton shirt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decrease quantity of Blue cotton shirt' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity of Blue cotton shirt' }));
    const line = screen.getByRole('button', { name: 'Remove Blue cotton shirt' }).parentElement?.parentElement;
    if (!line) throw new Error('Selected product line missing');
    expect(within(line).getByText('2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Blue cotton shirt' }));
    expect(screen.queryByText('Blue cotton shirt')).not.toBeInTheDocument();
  });
});