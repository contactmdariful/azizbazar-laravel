import { describe, expect, it } from 'vitest';
import { adminOrderSms, cooldownSms, orderSms, otpSms, paymentFailedSms, riskOrderSms, singleSms, SMS_TEMPLATES, stockSms } from '../../supabase/functions/_shared/sms';

const expectOne = (text: string) => {
  expect(text.length).toBeGreaterThan(0);
  expect(text.length).toBeLessThanOrEqual(160);
  expect(singleSms(text)).toBe(text);
};

describe('one-segment SMS rules', () => {
  it('accepts exactly 160 characters and rejects 161', () => {
    expect(singleSms('a'.repeat(160))).toHaveLength(160);
    expect(() => singleSms('a'.repeat(161))).toThrow('160-character');
  });
  it.each(['বাংলা', 'Hello 🛒', 'Hello ^', 'Hello {name}', 'Hello €', 'Hello ~'])('rejects non-basic GSM text %s instead of charging extra', text => {
    expect(() => singleSms(text)).toThrow();
  });
  it('replaces the taka symbol without triggering Unicode', () => {
    expect(singleSms('Paid ৳500')).toBe('Paid Tk 500');
  });
  it.each(Object.keys(SMS_TEMPLATES))('keeps %s in one segment after dynamic substitution', status => {
    expectOne(orderSms(status, { order_number: 'RS-20261023-1234', store_name: 'দোকান 🛒 ' + 'Store'.repeat(100), amount: 10000000, tracking_link: 'https://azizbazar.com/track-order?order=RS-20261023-1234' }));
  });
  it.each([5, 10])('preserves the six-digit OTP and %i-minute expiry', minutes => {
    const text = otpSms('012345', minutes);
    expect(text).toContain('012345');
    expect(text).toContain(`Valid ${minutes} mins`);
    expectOne(text);
  });
  it('does not truncate a long tracking URL, but falls back to an intact code', () => {
    const text = orderSms('shipped', { order_number: 'RS-20261023-1234', tracking_link: 'https://example.com/' + 'a'.repeat(250), tracking_code: 'AB123456' });
    expect(text).toContain('Track: AB123456');
    expectOne(text);
  });
  it('keeps the order reference when no tracking URL fits', () => {
    const text = orderSms('shipped', { order_number: 'RS-20261023-1234', tracking_link: 'https://example.com/' + 'a'.repeat(250) });
    expect(text).toContain('#RS-20261023-1234');
    expect(text).not.toContain('https:');
    expectOne(text);
  });
  it('summarizes admin orders without addresses or long Unicode names', () => {
    expectOne(adminOrderSms({ order_number: 'RS-20261023-1234', customer_name: 'মোঃ আরিফুল ' + 'x'.repeat(200), customer_phone: '8801700000000', total: 10000000 }, 'Store'.repeat(100)));
  });
  it('keeps risk alerts in one segment', () => {
    expectOne(riskOrderSms('RS-20261023-1234', '8801700000000', 49));
  });
  it('summarizes stock counts in one message, not a product list', () => {
    const text = stockSms(1000, 999, 'Store'.repeat(100));
    expect(text).toContain('1000 critical, 999 low');
    expectOne(text);
  });
  it('keeps cooldown alerts in one segment', () => {
    expectOne(cooldownSms('বাংলা দোকান'));
  });
  it('retains payment details without cutting long retry URLs', () => {
    const text = paymentFailedSms('RS-20261023-1234', 120, 'Store', 'https://example.com/' + 'a'.repeat(250));
    expect(text).toContain('Tk 120 failed for order #RS-20261023-1234');
    expect(text).not.toContain('https:');
    expectOne(text);
  });
  it('rejects an oversized order identifier instead of silently losing it', () => {
    expect(() => orderSms('pending', { order_number: 'X'.repeat(200) })).toThrow();
  });
});