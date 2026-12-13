import { FormEvent, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, Loader2, Search, ShieldCheck } from 'lucide-react';

interface CheckResult {
  phone: string;
  rating: number | null;
  totalDeliveries: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  courierData: Record<string, { success: number; cancel: number; total: number }>;
  cached: boolean;
  checkedAt: string;
  providerLabel?: string;
}

export default function ResellerFraudChecker() {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);

  const checkCustomer = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError('');
    setResult(null);
    const normalized = phone.trim().replace(/[\s()-]/g, '').replace(/^\+?880/, '0');
    if (!/^01[3-9]\d{8}$/.test(normalized)) {
      setError('Enter a valid Bangladesh mobile number.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: invocationError } = await supabase.functions.invoke('reseller-fraud-check', { body: { phone: normalized } });
      if (invocationError) {
        let message = invocationError.message;
        const context = invocationError.context;
        if (context instanceof Response) {
          const body = await context.json().catch(() => null);
          message = body?.message || message;
        }
        throw new Error(message);
      }
      if (!data?.success) throw new Error(data?.message || 'Courier history could not be verified.');
      setResult(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Courier history could not be verified.');
    } finally {
      setLoading(false);
    }
  };

  return <section className="space-y-6">
    <form onSubmit={checkCustomer} className="max-w-xl space-y-2">
      <Label htmlFor="fraud-customer-phone">Customer phone number</Label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input id="fraud-customer-phone" type="tel" inputMode="tel" autoComplete="off" placeholder="01XXXXXXXXX" maxLength={20} value={phone} disabled={loading} onChange={event => { setPhone(event.target.value); setResult(null); setError(''); }} className="min-w-0 flex-1" />
        <Button type="submit" disabled={loading || !phone.trim()} className="shrink-0 gap-2">{loading ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Search className="h-4 w-4" />}{loading ? 'Checking…' : 'Check customer'}</Button>
      </div>
    </form>
    {error && <div role="alert" className="flex items-start gap-2 border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" /><p>{error}</p></div>}
    <div aria-live="polite" aria-busy={loading}>
      {result && <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-5"><div><h2 className="text-xl font-semibold">{result.phone}</h2><p className="mt-1 text-sm text-muted-foreground">{result.cached ? 'Cached courier history' : 'Courier history'}{result.providerLabel ? ` from ${result.providerLabel}` : ''} · {new Date(result.checkedAt).toLocaleString('en-BD')}</p></div><div className="flex items-center gap-2"><ShieldCheck className={`h-5 w-5 ${result.rating !== null && result.rating < 60 ? 'text-destructive' : 'text-primary'}`} /><span className="font-medium">{result.rating === null ? 'No delivery history' : result.rating >= 80 ? 'High delivery success' : result.rating >= 60 ? 'Moderate delivery success' : 'Low delivery success'}</span></div></div>
        {!result.totalDeliveries ? <p className="py-8 text-center text-muted-foreground">No courier deliveries were found for this number.</p> : <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">{[['Delivery success rate', `${result.rating}%`], ['Delivered + cancelled', result.totalDeliveries], ['Delivered', result.successfulDeliveries], ['Cancelled / failed', result.failedDeliveries]].map(([label, value]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 text-3xl font-semibold tabular-nums">{typeof value === 'number' ? value.toLocaleString('en-BD') : value}</dd></div>)}</dl>
          <div className="overflow-x-auto border-t"><table className="w-full text-sm"><caption className="py-4 text-left text-base font-semibold">Courier breakdown</caption><thead className="border-b bg-muted/50 text-muted-foreground"><tr><th className="p-3 text-left font-medium">Courier</th><th className="p-3 text-right font-medium">Total</th><th className="p-3 text-right font-medium">Delivered</th><th className="p-3 text-right font-medium">Cancelled</th><th className="p-3 text-right font-medium">Success</th></tr></thead><tbody>{Object.entries(result.courierData).map(([name, stats]) => <tr key={name} className="border-b"><th className="p-3 text-left font-medium capitalize">{name}</th><td className="p-3 text-right tabular-nums">{stats.total}</td><td className="p-3 text-right tabular-nums">{stats.success}</td><td className="p-3 text-right tabular-nums">{stats.cancel}</td><td className="p-3 text-right tabular-nums">{stats.total ? `${Math.round(stats.success / stats.total * 100)}%` : '—'}</td></tr>)}</tbody></table></div>
        </>}
      </div>}
    </div>
  </section>;
}