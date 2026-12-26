import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
vi.mock('@/lib/metaPixel', () => ({ trackMetaEvent: vi.fn() }));

import InlineOrder from '@/components/lp/InlineOrder';

const rack = { id: 'p1', name_en: 'Shoe Rack', price: 900, compare_price: 1200, quantity: 1, display_price: null, effective_price: 900, images: ['https://x.test/a.jpg'],
  variants: [{ id: 'v-out', color: 'Black', color_hex: '#000', size: null, stock: 0 }, { id: 'v-ok', color: 'Silver', color_hex: '#ccc', size: null, stock: 3 }] };

afterEach(() => { cleanup(); invoke.mockReset(); });

describe('Landing order form (Zabely layout on Aziz checkout)', () => {
  it('shows the real delivery charges and a total that follows quantity and area', () => {
    render(<InlineOrder products={[rack]} slug="rack" rates={{ inside_dhaka: 70, outside_dhaka: 130 }} />);
    expect(screen.getByRole('button', { name: /অর্ডার কনফার্ম করুন — ৳970/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'বাড়ান' }));
    fireEvent.click(screen.getByRole('button', { name: /ঢাকার বাইরে/ }));
    expect(screen.getByRole('button', { name: /— ৳1,930/ })).toBeInTheDocument(); // 2 x 900 + 130
    expect(screen.getByText('অফার ডিসকাউন্ট')).toBeInTheDocument();
  });

  it('pre-selects the first colour in stock and sends quantity, variant and area with the order', async () => {
    invoke.mockResolvedValue({ data: { success: true, order_number: 'AB-1001' }, error: null });
    render(<InlineOrder products={[rack]} slug="rack" rates={{ inside_dhaka: 60, outside_dhaka: 120 }} />);
    expect(screen.getByRole('button', { name: /Black/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/আপনার নাম/), { target: { value: 'Rahim' } });
    fireEvent.change(screen.getByLabelText(/মোবাইল নম্বর/), { target: { value: '০১৭১১১১১১১১' } });
    fireEvent.change(screen.getByLabelText(/সম্পূর্ণ ঠিকানা/), { target: { value: 'Mirpur, Dhaka' } });
    fireEvent.click(screen.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }));
    await waitFor(() => expect(screen.getByText(/AB-1001/)).toBeInTheDocument());
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'checkout', slug: 'rack', customer_phone: '01711111111', shipping_zone: 'inside_dhaka', qty: 1, variants: { p1: 'v-ok' } });
  });

  it('checks the phone number before sending', () => {
    render(<InlineOrder products={[rack]} slug="rack" />);
    fireEvent.change(screen.getByLabelText(/আপনার নাম/), { target: { value: 'Rahim' } });
    fireEvent.change(screen.getByLabelText(/মোবাইল নম্বর/), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('১১ ডিজিটের');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('in the editor preview it never sends an order', () => {
    render(<InlineOrder preview products={[rack]} slug="rack" />);
    expect(screen.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ })).toBeDisabled();
  });

  it('variants without a colour or size name are not shown as a choice and are not sent', async () => {
    invoke.mockResolvedValue({ data: { success: true, order_number: 'AB-1002' }, error: null });
    render(<InlineOrder products={[{ ...rack, variants: [{ id: 'v-plain', color: null, color_hex: null, size: null, stock: 9 }] }]} slug="rack" />);
    expect(screen.queryByText('সাইজ')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/আপনার নাম/), { target: { value: 'Rahim' } });
    fireEvent.change(screen.getByLabelText(/মোবাইল নম্বর/), { target: { value: '01711111111' } });
    fireEvent.change(screen.getByLabelText(/সম্পূর্ণ ঠিকানা/), { target: { value: 'Dhaka' } });
    fireEvent.click(screen.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }));
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    expect(invoke.mock.calls[0][1].body.variants).toEqual({});
  });
});
