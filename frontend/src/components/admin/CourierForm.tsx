import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Eye, EyeOff } from 'lucide-react';

interface Courier {
  id: string;
  name: string;
  code: string;
  api_key: string | null;
  api_secret: string | null;
  webhook_secret?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface CourierFormProps {
  open: boolean;
  onClose: () => void;
  courier: Courier | null;
}

const COURIER_PRESETS = [
  { code: 'pathao', name: 'Pathao' },
  { code: 'steadfast', name: 'Steadfast' },
  { code: 'redx', name: 'RedX' },
  { code: 'custom', name: 'Custom' },
];

const CourierForm = ({ open, onClose, courier }: CourierFormProps) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState('');
  const [showWebhook, setShowWebhook] = useState(false);

  useEffect(() => {
    if (courier) {
      setName(courier.name);
      setCode(courier.code);
      setApiKey(courier.api_key || '');
      setApiSecret(courier.api_secret || '');
      setWebhookSecret(courier.webhook_secret || '');
      setIsActive(courier.is_active);
      
      const preset = COURIER_PRESETS.find(p => p.code === courier.code.toLowerCase());
      setSelectedPreset(preset ? preset.code : 'custom');
    } else {
      setName('');
      setCode('');
      setApiKey('');
      setApiSecret('');
      setWebhookSecret('');
      setIsActive(true);
      setSelectedPreset('');
    }
    setShowApiKey(false);
    setShowApiSecret(false);
    setShowWebhook(false);
  }, [courier, open]);

  const handlePresetChange = (presetCode: string) => {
    setSelectedPreset(presetCode);
    if (presetCode !== 'custom') {
      const preset = COURIER_PRESETS.find(p => p.code === presetCode);
      if (preset) {
        setName(preset.name);
        setCode(preset.code);
      }
    } else {
      if (!courier) {
        setName('');
        setCode('');
      }
    }
  };

  const trimmedToken = webhookSecret.trim();
  const tokenValid = trimmedToken === '' || /^[A-Za-z0-9_\-.=]{16,200}$/.test(trimmedToken);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const courierData = {
        name,
        code: code.toLowerCase(),
        api_key: apiKey.trim() || null,
        api_secret: apiSecret.trim() || null,
        webhook_secret: trimmedToken || null,
        is_active: isActive,
      };

      if (courier) {
        const { error } = await supabase
          .from('couriers')
          .update(courierData)
          .eq('id', courier.id);
        if (error) throw error;
      } else {
        // Check for duplicate code
        const { data: existing } = await supabase
          .from('couriers')
          .select('id')
          .eq('code', code.toLowerCase())
          .maybeSingle();

        if (existing) {
          throw new Error('A courier with this code already exists');
        }

        const { error } = await supabase.from('couriers').insert(courierData);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      toast({ title: courier ? 'Courier updated successfully' : 'Courier added successfully' });
      onClose();
    },
    onError: (error) => {
      toast({ title: 'Error saving courier', description: error.message, variant: 'destructive' });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      toast({ title: 'Please fill in all required fields', variant: 'destructive' });
      return;
    }
    if (!tokenValid) {
      toast({ title: 'Invalid webhook token', variant: 'destructive' });
      return;
    }
    saveMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{courier ? 'Edit Courier' : 'Add Courier'}</DialogTitle>
          <DialogDescription>
            Configure courier integration for order delivery
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!courier && (
            <div className="space-y-2">
              <Label htmlFor="preset">Courier Service</Label>
              <Select value={selectedPreset} onValueChange={handlePresetChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a courier service" />
                </SelectTrigger>
                <SelectContent>
                  {COURIER_PRESETS.map((preset) => (
                    <SelectItem key={preset.code} value={preset.code}>
                      {preset.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Display Name *</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Pathao"
                disabled={selectedPreset !== 'custom' && !courier}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code">Code *</Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toLowerCase())}
                placeholder="pathao"
                disabled={selectedPreset !== 'custom' && !courier}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="api-key">API Key</Label>
            <div className="relative">
              <Input
                id="api-key"
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Enter API key"
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3"
                onClick={() => setShowApiKey(!showApiKey)}
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="api-secret">API Secret</Label>
            <div className="relative">
              <Input
                id="api-secret"
                type={showApiSecret ? 'text' : 'password'}
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder="Enter API secret"
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3"
                onClick={() => setShowApiSecret(!showApiSecret)}
              >
                {showApiSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="webhook-token">Webhook Auth Token</Label>
            <div className="relative">
              <Input
                id="webhook-token"
                type={showWebhook ? 'text' : 'password'}
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder="Paste the Auth Token from the courier panel"
                className="pr-10 font-mono"
                autoComplete="off"
              />
              <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-full px-3" onClick={() => setShowWebhook(!showWebhook)} aria-label={showWebhook ? 'Hide token' : 'Show token'}>
                {showWebhook ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
            {!tokenValid && <p className="text-xs text-destructive">Use 16+ letters, digits or - _ . = only.</p>}
            <p className="text-xs text-muted-foreground">Must be exactly the same token saved in the courier's webhook settings. Needed for automatic status updates.</p>
          </div>

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <Label htmlFor="is-active" className="font-medium">
                Active
              </Label>
              <p className="text-sm text-muted-foreground">
                Enable this courier for order assignments
              </p>
            </div>
            <Switch
              id="is-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {courier ? 'Update' : 'Add'} Courier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CourierForm;
