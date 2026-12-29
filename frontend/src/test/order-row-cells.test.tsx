import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CustomerCell, MoneyCell, ProductCell, ResellerInfo, StatusCell, nextStep } from '@/components/admin/orders/OrderRowCells';

const base = { status: 'pending', customer_name: 'Test Buyer', customer_phone: '01700000000', customer_address: 'House 1', shipping_zone: 'outside_dhaka' };
const labels = { pending: 'Pending', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned', abandoned: 'Incomplete' };

describe('order list cells', () => {
  it('keeps the reseller box out of the customer cell and shows it on its own', () => {
    const { rerender } = render(<CustomerCell order={base} ratingLabel="Rating unavailable" onRating={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.queryByTestId('order-reseller')).toBeNull();
    rerender(<CustomerCell order={{ ...base, reseller_id: 'r1', reseller_business_name: 'Test Shop', reseller_phone: '01800000000', reseller_profit: 120, courier_source: 'reseller', customer_history: { orders: 3, delivered: 2, failed: 0 } }} ratingLabel="Rating unavailable" onRating={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.queryByTestId('order-reseller')).toBeNull();
    render(<ResellerInfo order={{ ...base, reseller_id: 'r1', reseller_business_name: 'Test Shop', reseller_phone: '01800000000', reseller_profit: 120, courier_source: 'reseller' }} />);
    const box = screen.getByTestId('order-reseller');
    expect(box.textContent).toContain('Test Shop');
    expect(box.textContent).toContain('৳120');
    expect(box.textContent).toContain('White-label courier');
    expect(screen.getByText(/Returning customer · 2 orders/)).toBeTruthy();
    expect(screen.getByLabelText('Call 01700000000').getAttribute('href')).toBe('tel:01700000000');
  });

  it('shows the rider note, booking time and next step for a parcel in transit', () => {
    render(<StatusCell labels={labels} colors={labels} onChange={vi.fn()} order={{ id: '1', order_number: 'A-1', status: 'shipped', consignment_id: 'C1', pickup_verified: true, label_created_at: '2026-12-01T10:00:00Z', courier_status_raw: 'pending', courier_message: 'Rider is on the way' }} />);
    expect(screen.getByTestId('rider-note').textContent).toContain('Rider is on the way');
    expect(screen.getByText(/Booked:/)).toBeTruthy();
    expect(screen.getByText('Awaiting courier delivery update')).toBeTruthy();
  });

  it('highlights the latest note under the customer address', () => {
    render(<CustomerCell order={{ ...base, latest_courier_note: 'Send it fast', latest_courier_note_source: 'reseller' }} ratingLabel="x" onRating={vi.fn()} onOpen={vi.fn()} />);
    const note = screen.getByTestId('order-note');
    expect(note.textContent).toContain('Reseller note');
    expect(note.textContent).toContain('Send it fast');
  });

  it('lists products and the profit split', () => {
    render(<><ProductCell items={[{ id: 'a', product_name: 'Rack', quantity: 2 }, { id: 'b', product_name: 'Mug', quantity: 1 }]} />
      <MoneyCell order={{ total: 500, advance_payment_status: 'paid', advance_payment_amount: 100 }} money={{ items: 450, delivery: 50, cost: 200, courier: 60, courier_estimated: true, cod_fee: 5, profit: 185, expected: true }} /></>);
    expect(screen.getByText('+1 more')).toBeTruthy();
    expect(screen.getByText('Advance paid')).toBeTruthy();
    expect(screen.getByText('Courier*')).toBeTruthy();
    expect(screen.getByText('Exp. profit')).toBeTruthy();
    expect(nextStep({ id: '1', order_number: 'x', status: 'delivered' })).toBeNull();
  });
});
