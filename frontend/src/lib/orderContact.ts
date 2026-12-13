/** Helpers for reaching a customer about an order that still needs confirmation. */

/** Bangladesh number in the digits-only international form wa.me expects (8801XXXXXXXXX), or null. */
export function bdWhatsappDigits(phone: string | null | undefined): string | null {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('880')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^1[3-9]\d{8}$/.test(d) ? `880${d}` : null;
}

export function confirmWhatsappText(o: { customer_name?: string | null; order_number: string; total?: number | string | null }, storeName = 'Aziz Bazar'): string {
  const name = (o.customer_name || '').trim();
  return [
    `আসসালামু আলাইকুম${name ? ` ${name}` : ''},`,
    `${storeName} থেকে আপনার অর্ডার #${o.order_number}${o.total != null ? ` (মোট ৳${o.total})` : ''} কনফার্মেশনের অপেক্ষায় আছে।`,
    'অর্ডারটি কনফার্ম করতে এই মেসেজের রিপ্লাই দিন অথবা আমাদের কল করুন। ধন্যবাদ!',
  ].join('\n');
}

export function whatsappConfirmLink(o: { customer_phone: string; customer_name?: string | null; order_number: string; total?: number | string | null }, storeName?: string): string | null {
  const digits = bdWhatsappDigits(o.customer_phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(confirmWhatsappText(o, storeName))}` : null;
}

const CHIME_KEY = 'aziz-admin-order-chime';
export const isChimeEnabled = () => { try { return localStorage.getItem(CHIME_KEY) !== 'off'; } catch { return true; } };
export const setChimeEnabled = (on: boolean) => { try { localStorage.setItem(CHIME_KEY, on ? 'on' : 'off'); } catch { /* storage unavailable */ } };

let ctx: AudioContext | null = null;
/** Short two-note chime made with the browser's own audio — no sound files. Silently does nothing if audio is blocked. */
export function playOrderChime() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch { /* audio not available */ }
}

/** Browsers only allow sound after the user interacts; prime the audio on the first click. */
export function unlockOrderChime() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* ignore */ }
}
