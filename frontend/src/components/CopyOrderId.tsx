import { useState, type MouseEvent } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

/** A small button beside an order ID that copies it. */
export default function CopyOrderId({ value, className }: { value: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async (e: MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error('Could not copy');
    }
  };
  return (
    <button type="button" onClick={copy} aria-label={`Copy order ID ${value}`} title="Copy order ID"
      className={cn('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white align-middle text-slate-500 hover:bg-slate-100 hover:text-slate-900', className)}>
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}
