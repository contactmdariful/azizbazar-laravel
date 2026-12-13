import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import BogoSettings from '@/components/admin/BogoSettings';

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: [
    { id: 'basket-id', name_en: 'Fishing Cage Basket', price: 420, sku: 'BASKET-420' },
    { id: 'fan-id', name_en: 'Rechargeable Fan', price: 1590, sku: 'FAN-1590' },
  ], isLoading: false, isError: false }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('free product search', () => {
  it.each(['cage basket', 'basket-420'])('selects the matching free product by %s', async (search) => {
    const onChange = vi.fn();
    render(<BogoSettings enabled freeProductId="" endsAt="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Free product' }));
    fireEvent.change(screen.getByLabelText('Search free products'), { target: { value: search } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    fireEvent.click(screen.getByRole('option'));
    expect(onChange).toHaveBeenCalledWith({ bogo_free_product_id: 'basket-id' });
  });
});