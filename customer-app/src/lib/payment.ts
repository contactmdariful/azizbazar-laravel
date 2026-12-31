/** True when the payment page has sent the customer back to the address we gave it (extra query values are fine). */
export function isReturnUrl(url: string, back: string): boolean {
  if (!url.startsWith(back)) return false;
  const next = url.charAt(back.length);
  return next === '' || next === '&' || next === '?' || next === '#' || next === '/';
}
