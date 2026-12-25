import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LandingPageRenderer, type LpProduct } from '@/components/landing-pages/LandingPageRenderer';
import type { Block } from '@/components/landing-pages/types';

// Phase 4 (landing-page spec completion): ViewContent fires once per (slug, product-set) mount of
// a real visitor's page, and InitiateCheckout fires once on the visitor's first interaction with
// any order-form field -- matching the existing ProductDetail.tsx/CheckoutModal.tsx firing
// patterns already used elsewhere in the storefront. Both are gated on `global.auto_pixel_events`
// AND on not being in the admin builder's edit mode (`edit` prop unset), so admin clicks while
// building/previewing a page are never counted as real-visitor events.

const mocks = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/metaPixel', () => ({ trackMetaEvent: mocks.track }));

afterEach(cleanup);
beforeEach(() => { mocks.track.mockClear(); });

const product: LpProduct = { id: 'p1', name_en: 'Honey Jar', slug: 'honey-jar', price: 450, quantity: 1, effective_price: 399 };

const orderFormTree: Block[] = [{ id: 'b1', type: 'orderform', props: {}, style: {} } as unknown as Block];

describe('LandingPageRenderer — Meta Pixel event firing (Phase 4)', () => {
  it('fires ViewContent once when auto_pixel_events is on and products are present', () => {
    render(
      <LandingPageRenderer tree={[]} products={[product]} comboPrice={null} slug="honey-deal" global={{ auto_pixel_events: true } as any} />,
    );
    expect(mocks.track).toHaveBeenCalledTimes(1);
    expect(mocks.track).toHaveBeenCalledWith('ViewContent', expect.objectContaining({ content_ids: ['p1'], content_type: 'product', value: 399, currency: 'BDT' }));
  });

  it('does not fire ViewContent when auto_pixel_events is off', () => {
    render(
      <LandingPageRenderer tree={[]} products={[product]} comboPrice={null} slug="honey-deal" global={{ auto_pixel_events: false } as any} />,
    );
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it('does not fire ViewContent when there are no products', () => {
    render(
      <LandingPageRenderer tree={[]} products={[]} comboPrice={null} slug="honey-deal" global={{ auto_pixel_events: true } as any} />,
    );
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it('does not fire ViewContent in admin edit/preview mode even with auto_pixel_events on', () => {
    const edit = { selectedId: null, onSelect: vi.fn(), onAction: vi.fn(), onTextChange: vi.fn(), dragId: null, onDragStart: vi.fn(), onDragEnd: vi.fn(), onDropBefore: vi.fn() };
    render(
      <LandingPageRenderer tree={[]} products={[product]} comboPrice={null} slug="honey-deal" global={{ auto_pixel_events: true } as any} edit={edit} />,
    );
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it('fires InitiateCheckout exactly once on the first order-form field interaction, not on every field', () => {
    const { getByPlaceholderText } = render(
      <LandingPageRenderer tree={orderFormTree} products={[product]} comboPrice={null} slug="honey-deal" global={{ auto_pixel_events: true } as any} />,
    );
    mocks.track.mockClear(); // drop the ViewContent call from mount

    const nameField = getByPlaceholderText('আপনার নাম');
    const phoneField = getByPlaceholderText('ফোন নম্বর (01XXXXXXXXX)');
    fireEvent.focus(nameField);
    fireEvent.focus(phoneField); // a second field focus must not fire a second event

    expect(mocks.track).toHaveBeenCalledTimes(1);
    expect(mocks.track).toHaveBeenCalledWith('InitiateCheckout', expect.objectContaining({ content_ids: ['p1'], content_type: 'product', currency: 'BDT' }));
  });

  it('does not fire InitiateCheckout when auto_pixel_events is off', () => {
    const { getByPlaceholderText } = render(
      <LandingPageRenderer tree={orderFormTree} products={[product]} comboPrice={null} slug="honey-deal" global={{ auto_pixel_events: false } as any} />,
    );
    mocks.track.mockClear();
    fireEvent.focus(getByPlaceholderText('আপনার নাম'));
    expect(mocks.track).not.toHaveBeenCalled();
  });
});
