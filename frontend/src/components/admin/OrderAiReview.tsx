import { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

/** Staff write what the customer said; Lovable AI summarizes verification concerns (hold vs confirm). */
const OrderAiReview = ({ orderId }: { orderId: string }) => {
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');

  const run = async () => {
    setLoading(true); setError('');
    try {
      const { data, error: err } = await supabase.functions.invoke('order-verification-ai', { body: { orderId, staffNotes: notes } });
      if (err) {
        let detail = err.message;
        try { const b = await (err as { context?: Response }).context?.json(); if (b?.error) detail = b.error; } catch { /* keep */ }
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
      setSummary(data.summary);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-l-4 border-l-primary">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2"><Sparkles className="h-4 w-4" /> AI verification check</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={3}
          placeholder="What did the customer say? e.g. didn't pick up twice, address unclear, asked to deliver next week…" />
        <Button onClick={run} disabled={loading} className="w-full sm:w-auto">
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          {loading ? 'Checking…' : summary ? 'Check again' : 'Summarize concerns'}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {summary && <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{summary}</div>}
        <p className="text-xs text-muted-foreground">AI-powered suggestion from order details and this customer's past orders. You make the final decision.</p>
      </CardContent>
    </Card>
  );
};

export default OrderAiReview;
