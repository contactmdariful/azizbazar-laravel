import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToLines, orderTotals, priceLines } from '../src/lib/cartLines.ts';
import { searchProducts, sortProducts, toProducts, type Product } from '../src/lib/catalog.ts';
import { cleanNumber, cleanPhone, localPhone, shortDate, tk } from '../src/lib/format.ts';
import { realProfit, reportTotals, type ReportRow } from '../src/lib/report.ts';
import { isNewer } from '../src/lib/version.ts';

const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', name_en: 'Boys Kurta Set', sku: 'BK1', is_featured: false, created_at: '2026-01-01', categories: [], description_en: null,
  price: 650, reseller_price: 390, suggested_selling_price: 750, images: [], variants: [{ id: 'v1', stock: 2, sizes: null, colors: null }], total_stock: 2, ...over,
});

test('money is grouped the Bangladeshi way', () => {
  assert.equal(tk(1234567.5), '৳12,34,567.50');
  assert.equal(tk(-390), '−৳390');
  assert.equal(tk(null), '৳0');
});

test('phone and number boxes accept Bangla digits and +880', () => {
  assert.equal(cleanPhone('+880 ১৭১২-৩৪৫৬৭৮'), '01712345678');
  assert.equal(cleanNumber('৳ ৬৫০'), '650');
  assert.equal(localPhone('8801712345678'), '01712345678');
});

test('dates show in Bangladesh time', () => {
  assert.equal(shortDate('2026-12-27 20:05:00', true), '28 Dec, 2:05 am');
});

test('cart never goes past stock', () => {
  const p = product();
  const once = addToLines([], p, null, 5);
  assert.equal(once[0].quantity, 2);
  assert.equal(addToLines(once, p)[0].quantity, 2);
  assert.equal(addToLines([], product({ variants: [{ id: 'v1', stock: 0, sizes: null, colors: null }] })).length, 0);
});

test('order profit and courier collection', () => {
  const p = product();
  const lines = priceLines(addToLines([], p), [p]);
  assert.deepEqual(orderTotals(lines, 650, 0, 60), { cost: 390, suggested: 750, minSale: 390, profit: 260, collect: 710 });
  assert.equal(priceLines(addToLines([], p), []).length, 0);
});

test('search matches every word; sold-out products go last', () => {
  const soldOut = product({ id: 'p2', name_en: 'Girls Dress', total_stock: 0, is_featured: true });
  const list = [soldOut, product()];
  assert.equal(searchProducts(list, 'kurta boys').length, 1);
  assert.equal(searchProducts(list, 'kurta girls').length, 0);
  assert.equal(sortProducts(list, 'recommended')[0].id, 'p1');
});

test('inactive products are not offered', () => {
  assert.equal(toProducts([{ reseller_price: 1, products: { id: 'x', name_en: 'X', is_active: false } }]).length, 0);
});

test('report profit matches the website rule', () => {
  const row: ReportRow = { id: '1', order_number: 'RS-1', status: 'delivered', created_at: '', customer_name: '', reseller_sale_amount: '650', reseller_profit: '260', reseller_customer_paid: '100', reseller_advance_prepaid: 40, courier_source: null };
  assert.equal(realProfit(row), 320);
  assert.equal(realProfit({ ...row, courier_source: 'reseller' }), 260);
  assert.deepEqual(reportTotals([row, { ...row, status: 'returned' }]), { delivered: 1, failed: 1, sales: 650, profit: 320 });
});

test('update notice compares version numbers, not text', () => {
  assert.equal(isNewer('1.10.0', '1.9.0'), true);
  assert.equal(isNewer('1.0.0', '1.0.0'), false);
});
