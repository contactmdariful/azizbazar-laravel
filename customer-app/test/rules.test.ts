import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceDue, allFreeDelivery, branchIds, deliveryCost, fullPhone, isBogoActive, loginEmail, unitPrice } from '../src/lib/rules.ts';
import { blocksOf } from '../src/lib/html.ts';
import { isReturnUrl } from '../src/lib/payment.ts';

test('quantity offer never raises the price', () => {
  const tiers = [{ qty: 2, price: 450 }, { qty: 4, price: 400 }];
  assert.equal(unitPrice(500, tiers, 1), 500);
  assert.equal(unitPrice(500, tiers, 3), 450);
  assert.equal(unitPrice(500, tiers, 5), 400);
  assert.equal(unitPrice(300, tiers, 5), 300);
});
test('delivery is free only when every product is', () => {
  const flags = [{ id: 'a', free_delivery: true }, { id: 'b', free_delivery: false }];
  assert.equal(allFreeDelivery(['a'], flags), true);
  assert.equal(allFreeDelivery(['a', 'b'], flags), false);
  assert.equal(allFreeDelivery([], flags), false);
  assert.equal(deliveryCost('inside_dhaka', { inside_dhaka: 70, outside_dhaka: 130 }, false), 70);
  assert.equal(deliveryCost('outside_dhaka', undefined, false), 120);
  assert.equal(deliveryCost('outside_dhaka', undefined, true), 0);
});
test('advance payment follows the website rule', () => {
  const rule = { is_enabled: true, threshold_percentage: 60, payment_type: 'shipping' as const };
  assert.equal(advanceDue(rule, true, { rating: 40, totalDeliveries: 5 }, 120, 620), 120);
  assert.equal(advanceDue({ ...rule, payment_type: 'full' }, true, { rating: 40, totalDeliveries: 5 }, 0, 500), 500);
  assert.equal(advanceDue(rule, true, { rating: 80, totalDeliveries: 5 }, 120, 620), 0);
  assert.equal(advanceDue(rule, true, { rating: 0, totalDeliveries: 0 }, 120, 620), 0);
  assert.equal(advanceDue(rule, false, { rating: 40, totalDeliveries: 5 }, 120, 620), 0);
});
test('phones, offers, categories', () => {
  assert.equal(fullPhone('01712-345678'), '8801712345678');
  assert.equal(fullPhone('+8801712345678'), '8801712345678');
  assert.equal(loginEmail('01712345678'), '01712345678@customer.local');
  assert.equal(isBogoActive({ bogo_enabled: true, bogo_free_product_id: 'x', bogo_ends_at: '2000-01-01T00:00:00Z' }), false);
  assert.equal(isBogoActive({ bogo_enabled: true, bogo_free_product_id: 'x' }), true);
  const cats = [{ id: '1', name_en: 'a', slug: 'a' }, { id: '2', name_en: 'b', slug: 'b', parent_id: '1' }, { id: '3', name_en: 'c', slug: 'c', parent_id: '2' }];
  assert.deepEqual([...branchIds(cats, '1')], ['1', '2', '3']);
});
test('descriptions become blocks', () => {
  assert.deepEqual(blocksOf('এক\n\nদুই &amp; তিন'), [{ type: 'p', text: 'এক' }, { type: 'p', text: 'দুই & তিন' }]);
  assert.deepEqual(blocksOf('<h2>শিরোনাম</h2><p>লেখা<br>আরও</p><ul><li><p>এক</p></li></ul><img src="/a.jpg"><script>x()</script>'),
    [{ type: 'h', text: 'শিরোনাম' }, { type: 'p', text: 'লেখা\nআরও' }, { type: 'li', text: 'এক' }, { type: 'img', src: '/a.jpg' }]);
});
test('payment return address', () => {
  assert.equal(isReturnUrl('https://x.com/payment-success?invoice_id=1', 'https://x.com/payment-success'), true);
  assert.equal(isReturnUrl('https://x.com/payment-successful', 'https://x.com/payment-success'), false);
});
