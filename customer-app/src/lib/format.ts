export const taka = (n: number | null | undefined) => `৳${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
export function day(value: string | null | undefined): string {
  if (!value) return '';
  // Times from the server are UTC even when they carry no zone.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const STATUS: Record<string, { label: string; tone: 'blue' | 'orange' | 'green' | 'red' | 'amber' | 'violet' | 'gray' }> = {
  pending: { label: 'অপেক্ষমাণ', tone: 'amber' }, confirmed: { label: 'কনফার্ম হয়েছে', tone: 'blue' }, processing: { label: 'প্রস্তুত হচ্ছে', tone: 'blue' },
  shipped: { label: 'কুরিয়ারে আছে', tone: 'violet' }, delivered: { label: 'ডেলিভারি হয়েছে', tone: 'green' }, cancelled: { label: 'বাতিল', tone: 'red' },
  returned: { label: 'রিটার্ন', tone: 'red' }, hold: { label: 'অপেক্ষমাণ', tone: 'amber' },
};
export const statusOf = (s: string) => STATUS[s] ?? { label: s, tone: 'gray' as const };
/** The steps shown on an order, and how far this one has got. */
export const STEPS = ['pending', 'confirmed', 'shipped', 'delivered'];
export const stepOf = (s: string) => (s === 'processing' ? 1 : STEPS.indexOf(s === 'hold' ? 'pending' : s));
