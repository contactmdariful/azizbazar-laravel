import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Colour pairs for the reseller panel's icon tiles (tinted background + strong icon colour). */
export const TONES = {
  orange: { bg: 'bg-orange-100', fg: 'text-orange-600', solid: 'bg-orange-500', ring: 'ring-orange-200', chip: 'bg-orange-100 text-orange-800' },
  blue: { bg: 'bg-blue-100', fg: 'text-blue-600', solid: 'bg-blue-500', ring: 'ring-blue-200', chip: 'bg-blue-100 text-blue-800' },
  green: { bg: 'bg-emerald-100', fg: 'text-emerald-600', solid: 'bg-emerald-500', ring: 'ring-emerald-200', chip: 'bg-emerald-100 text-emerald-800' },
  amber: { bg: 'bg-amber-100', fg: 'text-amber-600', solid: 'bg-amber-500', ring: 'ring-amber-200', chip: 'bg-amber-100 text-amber-800' },
  violet: { bg: 'bg-violet-100', fg: 'text-violet-600', solid: 'bg-violet-500', ring: 'ring-violet-200', chip: 'bg-violet-100 text-violet-800' },
  pink: { bg: 'bg-pink-100', fg: 'text-pink-600', solid: 'bg-pink-500', ring: 'ring-pink-200', chip: 'bg-pink-100 text-pink-800' },
  sky: { bg: 'bg-sky-100', fg: 'text-sky-600', solid: 'bg-sky-500', ring: 'ring-sky-200', chip: 'bg-sky-100 text-sky-800' },
  teal: { bg: 'bg-teal-100', fg: 'text-teal-600', solid: 'bg-teal-500', ring: 'ring-teal-200', chip: 'bg-teal-100 text-teal-800' },
  red: { bg: 'bg-red-100', fg: 'text-red-600', solid: 'bg-red-500', ring: 'ring-red-200', chip: 'bg-red-100 text-red-800' },
  rose: { bg: 'bg-rose-100', fg: 'text-rose-600', solid: 'bg-rose-500', ring: 'ring-rose-200', chip: 'bg-rose-100 text-rose-800' },
  slate: { bg: 'bg-slate-100', fg: 'text-slate-600', solid: 'bg-slate-500', ring: 'ring-slate-200', chip: 'bg-slate-100 text-slate-700' },
  gray: { bg: 'bg-slate-100', fg: 'text-slate-500', solid: 'bg-slate-400', ring: 'ring-slate-200', chip: 'bg-slate-100 text-slate-700' },
  indigo: { bg: 'bg-indigo-100', fg: 'text-indigo-600', solid: 'bg-indigo-500', ring: 'ring-indigo-200', chip: 'bg-indigo-100 text-indigo-800' },
} as const;
export type Tone = keyof typeof TONES;

export const IconTile = ({ icon: Icon, tone, size = 'md', className = '' }: { icon: any; tone: Tone; size?: 'sm' | 'md' | 'lg'; className?: string }) => {
  const box = size === 'sm' ? 'h-8 w-8 rounded-[10px]' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const ic = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  return <span aria-hidden="true" className={`flex shrink-0 items-center justify-center ${box} ${TONES[tone].bg} ${TONES[tone].fg} ${className}`}><Icon className={ic} strokeWidth={2.2} /></span>;
};

/** Page title row used on every reseller page. */
export const PageHead = ({ icon, tone, title, sub, actions }: { icon: any; tone: Tone; title: string; sub?: ReactNode; actions?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex min-w-0 items-center gap-3"><IconTile icon={icon} tone={tone} size="lg" /><div className="min-w-0"><h2 className="text-2xl font-extrabold leading-tight">{title}</h2>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div></div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`rounded-3xl border border-[#E8EAF0] bg-white ${className}`}>{children}</div>;

/** Balances are hidden until tapped, then hide again after 10 seconds. */
export function useRevealBalance(seconds = 10) {
  const [shown, setShown] = useState(false);
  const t = useRef<number>();
  useEffect(() => () => window.clearTimeout(t.current), []);
  const toggle = () => {
    window.clearTimeout(t.current);
    setShown((s) => {
      if (!s) t.current = window.setTimeout(() => setShown(false), seconds * 1000);
      return !s;
    });
  };
  return { shown, toggle };
}

export const Masked = ({ shown, value, className = '' }: { shown: boolean; value: string; className?: string }) => (
  shown ? <span className={className}>{value}</span> : <span className={className} aria-label="Hidden amount"><span aria-hidden="true">৳ ••••</span></span>
);

export const RevealButton = ({ shown, toggle, dark = false }: { shown: boolean; toggle: () => void; dark?: boolean }) => (
  <button type="button" onClick={toggle} aria-pressed={shown} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-bold transition ${dark ? 'bg-white text-[#0B1120] hover:bg-slate-100' : 'border border-[#E8EAF0] bg-white text-slate-800 hover:bg-slate-50'}`}>
    {shown ? <EyeOff className="h-[18px] w-[18px] text-orange-500" strokeWidth={2.4} aria-hidden="true" /> : <Eye className="h-[18px] w-[18px] text-orange-500" strokeWidth={2.4} aria-hidden="true" />}
    {shown ? 'Hide balance' : 'Tap for balance'}
  </button>
);
