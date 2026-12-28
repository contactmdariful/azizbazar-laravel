import { useState, useEffect, forwardRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import ExtraPixels from './ExtraPixels';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, TestTube, Eye, EyeOff } from 'lucide-react';
import { Json } from '@/integrations/supabase/types';

interface MetaTrackingConfig {
  pixel_id: string;
  capi_access_token: string;
  test_event_code: string;
  dataset_id: string;
  browser_pixel_enabled: boolean;
  server_capi_enabled: boolean;
  debug_enabled: boolean;
  site_url: string;
}

const DEFAULT_CONFIG: MetaTrackingConfig = {
  pixel_id: '',
  capi_access_token: '',
  test_event_code: '',
  dataset_id: '',
  browser_pixel_enabled: false,
  server_capi_enabled: false,
  debug_enabled: false,
  site_url: 'https://azizbazar.com',
};

const MetaTrackingSettings = forwardRef<HTMLDivElement>((_, ref) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [config, setConfig] = useState<MetaTrackingConfig>(DEFAULT_CONFIG);
  const [showToken, setShowToken] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const { data: savedConfig, isLoading } = useQuery({
    queryKey: ['admin-meta-tracking'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'meta_tracking_config')
        .maybeSingle();
      if (error) throw error;
      return data?.value as unknown as MetaTrackingConfig | null;
    },
  });

  useEffect(() => {
    if (savedConfig) {
      setConfig({ ...DEFAULT_CONFIG, ...savedConfig });
    }
  }, [savedConfig]);

  const saveMutation = useMutation({
    mutationFn: async (cfg: MetaTrackingConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id, value')
        .eq('key', 'meta_tracking_config')
        .maybeSingle();

      if (existing) {
        // The additional Pixels list is saved by its own card: keep the newest one.
        const extra = ((existing.value || {}) as Record<string, unknown>).extra_pixels;
        const { error } = await supabase
          .from('site_settings')
          .update({ value: { ...cfg, ...(extra !== undefined ? { extra_pixels: extra } : {}) } as unknown as Json })
          .eq('key', 'meta_tracking_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'meta_tracking_config', value: cfg as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-meta-tracking'] });
      queryClient.invalidateQueries({ queryKey: ['meta-tracking-config'] });
      toast({ title: 'Meta tracking settings saved successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error saving settings', description: error.message, variant: 'destructive' });
    },
  });

  const handleSave = () => saveMutation.mutate(config);

  const handleTestEvents = async () => {
    setIsTesting(true);
    try {
      // Test PageView
      const pvRes = await supabase.functions.invoke('meta-capi', {
        body: {
          event_name: 'PageView',
          event_id: crypto.randomUUID(),
          event_source_url: `${config.site_url || 'https://azizbazar.com'}${window.location.pathname}`,
          user_data: {},
          custom_data: {},
        },
      });

      // Test Purchase
      const purchaseRes = await supabase.functions.invoke('meta-capi', {
        body: {
          event_name: 'Purchase',
          test_mode: true,
          event_id: crypto.randomUUID(),
          event_source_url: `${config.site_url || 'https://azizbazar.com'}${window.location.pathname}`,
          user_data: {},
          custom_data: {
            value: 999,
            currency: 'BDT',
            content_ids: ['test-product-123'],
            content_type: 'product',
            num_items: 1,
          },
        },
      });

      const pvOk = pvRes.error ? false : pvRes.data?.success;
      const purchaseOk = purchaseRes.error ? false : purchaseRes.data?.success;

      toast({
        title: 'Test Events Sent',
        description: `PageView: ${pvOk ? '✅' : '❌'} | Purchase: ${purchaseOk ? '✅' : '❌'}. Check Meta Events Manager for results.`,
        variant: pvOk && purchaseOk ? 'default' : 'destructive',
      });
    } catch (err: any) {
      toast({ title: 'Test failed', description: err.message, variant: 'destructive' });
    } finally {
      setIsTesting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <Card ref={ref}>
      <CardHeader>
        <CardTitle>Meta (Facebook) Pixel & CAPI</CardTitle>
        <CardDescription>
          Configure dual tracking — browser Pixel + server Conversions API with automatic deduplication.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Site URL */}
        <div className="space-y-2">
          <Label htmlFor="site-url">Site URL (Production Domain)</Label>
          <Input
            id="site-url"
            value={config.site_url}
            onChange={(e) => setConfig({ ...config, site_url: e.target.value })}
            placeholder="https://azizbazar.com"
          />
          <p className="text-xs text-muted-foreground">
            This URL is used in Meta Events (instead of the preview URL)
          </p>
        </div>

        {/* Pixel ID */}
        <div className="space-y-2">
          <Label htmlFor="pixel-id">Pixel ID</Label>
          <Input
            id="pixel-id"
            value={config.pixel_id}
            onChange={(e) => setConfig({ ...config, pixel_id: e.target.value })}
            placeholder="e.g. 123456789012345"
          />
        </div>

        {/* Access Token */}
        <div className="space-y-2">
          <Label htmlFor="capi-token">CAPI Access Token</Label>
          <div className="relative">
            <Input
              id="capi-token"
              type={showToken ? 'text' : 'password'}
              value={config.capi_access_token}
              onChange={(e) => setConfig({ ...config, capi_access_token: e.target.value })}
              placeholder="EAAxxxxxxxx..."
              className="pr-10"
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowToken(!showToken)}
            >
              {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Never exposed to the browser. Only used server-side in the edge function.
          </p>
        </div>

        {/* Test Event Code */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="test-code">Test Event Code (optional)</Label>
            <Input
              id="test-code"
              value={config.test_event_code}
              onChange={(e) => setConfig({ ...config, test_event_code: e.target.value })}
              placeholder="TEST12345"
            />
            <p className="text-xs text-muted-foreground">
              For Meta Events Manager test mode
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dataset-id">Dataset ID (optional)</Label>
            <Input
              id="dataset-id"
              value={config.dataset_id}
              onChange={(e) => setConfig({ ...config, dataset_id: e.target.value })}
              placeholder="Optional"
            />
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label className="text-base">Enable Browser Pixel</Label>
              <p className="text-sm text-muted-foreground">
                Load Meta Pixel script and fire events in the browser
              </p>
            </div>
            <Switch
              checked={config.browser_pixel_enabled}
              onCheckedChange={(v) => setConfig({ ...config, browser_pixel_enabled: v })}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label className="text-base">Enable Server-side CAPI</Label>
              <p className="text-sm text-muted-foreground">
                Send events via Conversions API from the server
              </p>
            </div>
            <Switch
              checked={config.server_capi_enabled}
              onCheckedChange={(v) => setConfig({ ...config, server_capi_enabled: v })}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label className="text-base">Enable Debug Logging</Label>
              <p className="text-sm text-muted-foreground">
                Log events to browser console for debugging
              </p>
            </div>
            <Switch
              checked={config.debug_enabled}
              onCheckedChange={(v) => setConfig({ ...config, debug_enabled: v })}
            />
          </div>
        </div>

        {/* Security Note */}
        <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-4">
          <p className="text-foreground text-sm font-medium">🔒 Security</p>
          <p className="text-muted-foreground text-sm mt-1">
            The CAPI Access Token is stored in the database and only read by the server-side edge function. It is never sent to the browser.
          </p>
        </div>

        {/* Test Button */}
        <div className="rounded-lg border p-4 bg-muted/30 space-y-3">
          <Label className="text-base">Test Events</Label>
          <p className="text-sm text-muted-foreground">
            Fire a test PageView + Purchase event to verify your configuration
          </p>
          <Button
            variant="outline"
            onClick={handleTestEvents}
            disabled={isTesting || !config.pixel_id || !config.capi_access_token || !config.server_capi_enabled}
          >
            {isTesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <TestTube className="mr-2 h-4 w-4" />}
            Send Test Events
          </Button>
        </div>

        {/* Save */}
        <Button onClick={handleSave} disabled={saveMutation.isPending}>
          {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Save Meta Tracking Settings
        </Button>
        <ExtraPixels mainPixel={config.pixel_id} />
      </CardContent>
    </Card>
  );
});

MetaTrackingSettings.displayName = 'MetaTrackingSettings';

export default MetaTrackingSettings;
