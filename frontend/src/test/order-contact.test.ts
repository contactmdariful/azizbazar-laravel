import { describe, expect, it } from 'vitest';
import { bdWhatsappDigits, whatsappConfirmLink, confirmWhatsappText } from '@/lib/orderContact';
import { confirmReminderSms } from '@/lib/sms';

describe('order confirmation contact', () => {
  it('converts Bangladesh mobile numbers to the WhatsApp international form', () => {
    expect(bdWhatsappDigits('01712345678')).toBe('8801712345678');
    expect(bdWhatsappDigits('+880 1712-345678')).toBe('8801712345678');
    expect(bdWhatsappDigits('8801712345678')).toBe('8801712345678');
    expect(bdWhatsappDigits('12345')).toBeNull();
  });

  it('builds a WhatsApp link with the order number in the message', () => {
    const link = whatsappConfirmLink({ customer_phone: '01712345678', customer_name: 'Suvi', order_number: 'ORD-20261107-9809', total: 840 });
    expect(link?.startsWith('https://wa.me/8801712345678?text=')).toBe(true);
    expect(confirmWhatsappText({ order_number: 'ORD-20261107-9809', total: 840 })).toContain('ORD-20261107-9809');
  });

  it('keeps the reminder SMS to one standard message with the store phone', () => {
    const sms = confirmReminderSms('ORD-20261107-9809', '01712-345678', 'Aziz Bazar');
    expect(sms.length).toBeLessThanOrEqual(160);
    expect(sms).toContain('01712345678');
    expect(() => confirmReminderSms('ORD-1', '', 'Aziz Bazar')).toThrow();
  });
});
