import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';

/** Checks every parcel still with a courier right now (also runs automatically every 30 minutes). */
export default function SyncAllCouriersButton() {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const run = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('courier-auto-sync', { body: {} });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast({
        title: 'Courier status checked',
        description: `${data.checked} parcels checked, ${data.updated} updated${data.errors ? `, ${data.errors} failed` : ''}${data.remaining ? '. More remain — run again.' : ''}`,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    } catch (e) {
      toast({ title: 'Courier check failed', description: e instanceof Error ? e.message : 'Please try again', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline" size="sm" className="h-9" onClick={run} disabled={busy}>
            <RefreshCw className={`h-4 w-4 mr-2 ${busy ? 'animate-spin' : ''}`} />
            {busy ? 'Syncing…' : 'Sync all now'}
          </Button>
        </TooltipTrigger>
        <TooltipContent>Checks all parcels with the courier now. Runs automatically every 30 minutes.</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
