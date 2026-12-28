import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, ExternalLink } from 'lucide-react';
import { Json } from '@/integrations/supabase/types';

interface ClarityConfig {
  enabled: boolean;
  project_id: string;
}

const DEFAULT_CONFIG: ClarityConfig = { enabled: false, project_id: '' };

/** Letters/numbers only, 6-20 chars — matches a real Clarity project id. */
const isClarityId = (id: string) => /^[a-zA-Z0-9]{6,20}$/.test(id);

const SETTING_KEY = 'clarity_config';

const ClaritySettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [config, setConfig] = useState<ClarityConfig>(DEFAULT_CONFIG);

  const { data: savedConfig, isLoading } = useQuery({
    queryKey: ['admin-clarity-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();
      if (error) throw error;
      return data?.value as unknown as ClarityConfig | null;
    },
  });

  useEffect(() => {
    if (savedConfig) setConfig({ ...DEFAULT_CONFIG, ...savedConfig });
  }, [savedConfig]);

  const saveMutation = useMutation({
    mutationFn: async (cfg: ClarityConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: cfg as unknown as Json })
          .eq('key', SETTING_KEY);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: SETTING_KEY, value: cfg as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-clarity-config'] });
      queryClient.invalidateQueries({ queryKey: ['clarity-config'] });
      toast({ title: config.enabled ? 'Clarity settings saved — on' : 'Clarity settings saved — off' });
    },
    onError: (error: Error) => {
      toast({ title: 'Could not save', description: error.message, variant: 'destructive' });
    },
  });

  const id = config.project_id.trim();
  const idOk = id === '' || isClarityId(id);

  const handleSave = () => {
    if (config.enabled && !isClarityId(id)) {
      toast({ title: 'Enter the Clarity Project ID first', description: 'Letters and numbers, 6-20 characters (e.g. ab12cd34ef)', variant: 'destructive' });
      return;
    }
    saveMutation.mutate(config);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Microsoft Clarity</CardTitle>
        <CardDescription>
          Set the Clarity project ID for visitor recordings, heatmaps and scroll-depth tracking.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label className="text-base">Keep Clarity on</Label>
            <p className="text-sm text-muted-foreground">
              {config.enabled ? 'On' : 'Off'}
            </p>
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={(v) => setConfig({ ...config, enabled: v })}
            aria-label="Clarity on or off"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="clarity-id">Project ID</Label>
          <Input
            id="clarity-id"
            value={config.project_id}
            placeholder="e.g. ab12cd34ef"
            maxLength={20}
            onChange={(e) => setConfig({ ...config, project_id: e.target.value.trim() })}
            aria-invalid={!idOk}
          />
          <p className={idOk ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
            {idOk
              ? 'In the Clarity dashboard: Settings → Overview → Project ID (the short code of the tracking script).'
              : 'The ID has only letters and numbers, 6-20 characters.'}
          </p>
        </div>

        <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-4">
          <p className="text-foreground text-sm font-medium">Note</p>
          <p className="text-muted-foreground text-sm mt-1">
            Only the configuration is saved here. Adding the real Clarity script to the website pages (a storefront code change) is a separate, later step.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href="https://clarity.microsoft.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            Open Clarity <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button onClick={handleSave} disabled={saveMutation.isPending || !idOk}>
            {saveMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default ClaritySettings;
