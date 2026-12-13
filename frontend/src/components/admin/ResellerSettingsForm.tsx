import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save } from 'lucide-react';

export default function ResellerSettingsForm() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [pack, setPack] = useState('');
  const [minimum, setMinimum] = useState('');
  const { data: settings, isLoading, error } = useQuery({
    queryKey: ['reseller-settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('reseller_settings').select('*').limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => { if (settings) { setPack(String(settings.packaging_cost)); setMinimum(String(settings.min_withdraw_amount)); } }, [settings]);
  const save = useMutation({
    mutationFn: async () => {
      if (!settings) throw new Error('Settings are unavailable');
      const { error } = await supabase.from('reseller_settings').update({ packaging_cost: Number(pack), min_withdraw_amount: Number(minimum) }).eq('id', settings.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['reseller-settings'] }); toast({ title: 'Settings saved' }); },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  if (error || !settings) return <p className="text-destructive">{error ? 'Unable to load reseller settings.' : 'No reseller settings found.'}</p>;
  const valid = pack.trim() !== '' && minimum.trim() !== '' && Number.isFinite(Number(pack)) && Number(pack) >= 0 && Number.isFinite(Number(minimum)) && Number(minimum) >= 0;
  return <form className="max-w-2xl space-y-6" onSubmit={e => { e.preventDefault(); if (valid) save.mutate(); }}>
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="packaging-cost">Packaging cost per order (৳)</Label><Input id="packaging-cost" type="number" min="0" step="any" required value={pack} onChange={e => setPack(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="minimum-withdrawal">Minimum withdraw (৳)</Label><Input id="minimum-withdrawal" type="number" min="0" step="any" required value={minimum} onChange={e => setMinimum(e.target.value)} /></div>
    </div>
    <Button type="submit" disabled={!valid || save.isPending}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save settings</Button>
  </form>;
}