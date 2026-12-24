import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OrderMoneyBreakdown, formatMoneyTk, type OrderMoney } from '@/components/admin/orders/OrderMoneyBreakdown';

afterEach(cleanup);

const base: OrderMoney = {
  items: 1000,
  delivery: 120,
  cost: 400,
  courier: 120,
  courier_estimated: false,
  cod_fee: 11,
  profit: 589,
  expected: false,
};

describe('formatMoneyTk', () => {
  it('rounds and adds the Taka sign', () => expect(formatMoneyTk(589.4)).toBe('৳589'));
  it('comma-separates large amounts', () => expect(formatMoneyTk(12000)).toBe('৳12,000'));
});

describe('OrderMoneyBreakdown', () => {
  it('renders a dash when there is no money breakdown (RPC not yet redeployed, etc.)', () => {
    render(<OrderMoneyBreakdown money={undefined} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('shows items, delivery, cost, courier and COD fee as negative lines and a positive profit line', () => {
    render(<OrderMoneyBreakdown money={base} />);
    expect(screen.getByText('৳1,000')).toBeInTheDocument(); // items
    expect(screen.getByText('-৳400')).toBeInTheDocument(); // cost
    expect(screen.getByText('-৳120')).toBeInTheDocument(); // courier (known, no asterisk)
    expect(screen.getByText('Courier')).toBeInTheDocument();
    expect(screen.getByText('-৳11')).toBeInTheDocument(); // cod fee
    expect(screen.getByText('Profit')).toBeInTheDocument(); // not "expected" since delivered
    expect(screen.getByText('৳589')).toBeInTheDocument();
  });

  it('marks the courier charge as estimated with an asterisk and a footnote when the real charge is unknown', () => {
    render(<OrderMoneyBreakdown money={{ ...base, courier_estimated: true }} />);
    expect(screen.getByText('Courier*')).toBeInTheDocument();
    expect(screen.getByText('*estimated')).toBeInTheDocument();
  });

  it('labels the profit line "Exp. profit" for pipeline (not-yet-delivered) orders', () => {
    render(<OrderMoneyBreakdown money={{ ...base, expected: true }} />);
    expect(screen.getByText('Exp. profit')).toBeInTheDocument();
  });

  it('shows "Free" delivery when delivery charge is zero', () => {
    render(<OrderMoneyBreakdown money={{ ...base, delivery: 0 }} />);
    expect(screen.getByText('Free')).toBeInTheDocument();
  });

  it('renders a dash profit for cancelled/abandoned orders (profit is null, not zero)', () => {
    render(<OrderMoneyBreakdown money={{ ...base, cost: 0, courier: 0, cod_fee: 0, profit: null }} />);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  it('colors a negative profit red and a non-negative profit green', () => {
    const { container: lossContainer } = render(<OrderMoneyBreakdown money={{ ...base, profit: -50 }} />);
    expect(lossContainer.querySelector('.text-red-600')).not.toBeNull();
    cleanup();
    const { container: profitContainer } = render(<OrderMoneyBreakdown money={base} />);
    expect(profitContainer.querySelector('.text-emerald-600')).not.toBeNull();
  });
});
