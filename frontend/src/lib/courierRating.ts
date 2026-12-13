export function courierPhoneKey(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits.startsWith('880') ? digits : '880' + (digits.startsWith('0') ? digits.slice(1) : digits);
}