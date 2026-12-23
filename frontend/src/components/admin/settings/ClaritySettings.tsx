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
      toast({ title: config.enabled ? 'Clarity সেটিংস সেভ হয়েছে — চালু আছে' : 'Clarity সেটিংস সেভ হয়েছে — বন্ধ আছে' });
    },
    onError: (error: Error) => {
      toast({ title: 'সেভ করা যায়নি', description: error.message, variant: 'destructive' });
    },
  });

  const id = config.project_id.trim();
  const idOk = id === '' || isClarityId(id);

  const handleSave = () => {
    if (config.enabled && !isClarityId(id)) {
      toast({ title: 'আগে Clarity Project ID দিন', description: 'ইংরেজি অক্ষর ও সংখ্যা, ৬-২০ ক্যারেক্টার (যেমন: ab12cd34ef)', variant: 'destructive' });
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
          ভিজিটর রেকর্ডিং, হিটম্যাপ ও স্ক্রল-ডেপথ ট্র্যাকিংয়ের জন্য Clarity প্রজেক্ট আইডি কনফিগার করুন।
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label className="text-base">Clarity চালু রাখুন</Label>
            <p className="text-sm text-muted-foreground">
              {config.enabled ? 'চালু আছে' : 'বন্ধ আছে'}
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
            placeholder="যেমন: ab12cd34ef"
            maxLength={20}
            onChange={(e) => setConfig({ ...config, project_id: e.target.value.trim() })}
            aria-invalid={!idOk}
          />
          <p className={idOk ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
            {idOk
              ? 'Clarity ড্যাশবোর্ডে: Settings → Overview → Project ID (ট্র্যাকিং স্ক্রিপ্টের শর্ট কোড)।'
              : 'আইডিতে শুধু ইংরেজি অক্ষর ও সংখ্যা থাকবে, ৬-২০ ক্যারেক্টার।'}
          </p>
        </div>

        <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-4">
          <p className="text-foreground text-sm font-medium">নোট</p>
          <p className="text-muted-foreground text-sm mt-1">
            এখানে শুধু কনফিগারেশন সেভ হবে। ওয়েবসাইটের পাতায় সত্যিকার Clarity স্ক্রিপ্ট বসানো (স্টোরফ্রন্টের কোড পরিবর্তন) একটা আলাদা, পরের ধাপের কাজ।
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href="https://clarity.microsoft.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            Clarity খুলুন <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button onClick={handleSave} disabled={saveMutation.isPending || !idOk}>
            {saveMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            সেভ করুন
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default ClaritySettings;
