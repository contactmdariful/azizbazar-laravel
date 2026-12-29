import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReturnUrl } from '../src/lib/payment.ts';

const back = 'https://azizbazar.com/reseller?section=wallet';

test('the return address closes the payment screen', () => {
  assert.ok(isReturnUrl(back, back));
  assert.ok(isReturnUrl(`${back}&invoice_id=abc`, back));
});

test('other pages stay in the payment screen', () => {
  assert.equal(isReturnUrl('https://pay.example.com/checkout/abc', back), false);
  assert.equal(isReturnUrl(`https://pay.example.com/?redirect=${back}`, back), false);
  assert.equal(isReturnUrl('https://azizbazar.com/reseller?section=walletx', back), false);
});
