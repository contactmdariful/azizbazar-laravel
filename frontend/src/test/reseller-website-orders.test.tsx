import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { SourceChip, type ROrder } from '@/components/reseller/ResellerOrders';
import { RiskNote } from '@/components/reseller/ResellerWebsiteOrders';

afterEach(cleanup);

describe('website orders in the reseller panel', () => {
  it('shows where an order came from', () => {
    const o = { source: { type: 'api', site: 'myshop.com', number: '1234', external_id: 'myshop.com#1234' } } as unknown as ROrder;
    render(<SourceChip o={o} />);
    expect(screen.getByText('Website · myshop.com #1234')).toBeInTheDocument();
    cleanup();
    const { container } = render(<SourceChip o={{ source: { type: 'panel', site: null, number: null, external_id: null } } as unknown as ROrder} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('explains the customer record in plain words', () => {
    render(<RiskNote risk={{ level: 'medium', aziz_bazar: { orders: 3, delivered: 2, returned: 1 }, couriers: { total: 10, delivered: 7, success_rate: 70 } }} />);
    expect(screen.getByText('Some returns — call before sending')).toBeInTheDocument();
    expect(screen.getByText(/7 of 10 parcels delivered · Aziz Bazar: 2 delivered, 1 returned/)).toBeInTheDocument();
  });
});
