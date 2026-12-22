import { useEffect, useState } from 'react';
import { isImageSizeOk } from '@/lib/file-size';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2, Lock, Trash2, Truck, Upload } from 'lucide-react';
import { callManageResellers } from '@/components/admin/ResellerEditDialog';

type CourierRow = { id: string; code: string; store_id: string | null; is_active: boolean | number; created_at: string };
type CourierCreds = { couriers: CourierRow[]; is_premium: boolean; use_own_courier: boolean };

const COURIERS: Array<{ code: string; label: string }> = [
  { code: 'pathao', label: 'Pathao' },
  { code: 'steadfast', label: 'Steadfast' },
  { code: 'redx', label: 'RedX' },
];

const ResellerStoreSettings = ({ reseller }: { reseller: any }) => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [store, setStore] = useState({ store_name: '', store_address: '' });
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [form, setForm] = useState<Record<string, { api_key: string; api_secret: string; store_id: string }>>({});

  useEffect(() => {
    setStore({ store_name: reseller?.store_name ?? '', store_address: reseller?.store_address ?? '' });
  }, [reseller]);

  const { data: creds, refetch } = useQuery<CourierCreds>({
    queryKey: ['reseller-courier-credentials'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).functions.invoke('manage-resellers', { body: { action: 'courier_credentials_list' } });
      if (error) throw error;
      return { couriers: data?.couriers || [], is_premium: !!data?.is_premium, use_own_courier: !!data?.use_own_courier };
    },
  });

  const wrap = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e: any) { toast.error(e.message || 'Something went wrong'); }
    finally { setBusy(null); }
  };

  const refreshReseller = () => qc.invalidateQueries({ queryKey: ['my-reseller'] });

  const saveStore = () => wrap('store', async () => {
    await callManageResellers({ action: 'store_settings_update', ...store });
    refreshReseller();
    toast.success('স্টোরের তথ্য সেভ হয়েছে।');
  });

  const uploadLogo = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('একটি ছবি ফাইল বাছাই করুন'); return; }
    if (!isImageSizeOk(file)) return;
    setUploadingLogo(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `reseller-stores/${reseller.id}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('branding').upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const url = supabase.storage.from('branding').getPublicUrl(path).data.publicUrl;
      await callManageResellers({ action: 'store_settings_update', ...store, store_logo_url: url });
      refreshReseller();
      toast.success('লোগো আপডেট হয়েছে।');
    } catch (e: any) { toast.error(e.message || 'আপলোড ব্যর্থ হয়েছে'); }
    finally { setUploadingLogo(false); }
  };

  const isPremium = creds?.is_premium ?? false;
  const activeCourier = (code: string) => creds?.couriers?.find((c) => c.code === code);

  const saveCourier = (code: string) => wrap(`courier-${code}`, async () => {
    const f = form[code] || { api_key: '', api_secret: '', store_id: '' };
    if (!f.api_key.trim()) throw new Error('API key আবশ্যক');
    await callManageResellers({ action: 'courier_credentials_upsert', code, api_key: f.api_key.trim(), api_secret: f.api_secret.trim() || undefined, store_id: f.store_id.trim() || undefined });
    setForm((s) => ({ ...s, [code]: { api_key: '', api_secret: '', store_id: '' } }));
    refetch();
    toast.success(`${code} কানেক্ট হয়েছে।`);
  });

  const removeCourier = (code: string) => wrap(`remove-${code}`, async () => {
    await callManageResellers({ action: 'courier_credentials_delete', code });
    refetch();
    toast.success('মুছে ফেলা হয়েছে।');
  });

  const toggleOwnCourier = (on: boolean) => wrap('toggle', async () => {
    await callManageResellers({ action: 'toggle_own_courier', on });
    refetch();
    toast.success(on ? 'নিজস্ব কুরিয়ার সক্রিয় হয়েছে।' : 'নিজস্ব কুরিয়ার বন্ধ হয়েছে।');
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">স্টোর ব্র্যান্ডিং</CardTitle>
          <CardDescription>আপনার নিজের স্টোরের নাম, ঠিকানা ও লোগো — এটি সবসময় এডিট করা যাবে, প্রিমিয়াম না হলেও।</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border bg-muted">
              {reseller?.store_logo_url ? <img src={reseller.store_logo_url} alt="Store logo" className="h-full w-full object-cover" /> : <Upload className="h-5 w-5 text-muted-foreground" />}
            </div>
            <div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                {uploadingLogo && <Loader2 className="h-4 w-4 animate-spin" />}লোগো আপলোড করুন
                <input type="file" accept="image/*" className="sr-only" disabled={uploadingLogo} onChange={(e) => uploadLogo(e.target.files?.[0])} />
              </label>
              <p className="mt-1 text-xs text-muted-foreground">JPG বা PNG, সর্বোচ্চ ২ MB</p>
            </div>
          </div>
          <div className="space-y-2"><Label>স্টোরের নাম</Label><Input value={store.store_name} onChange={(e) => setStore((s) => ({ ...s, store_name: e.target.value }))} placeholder="যেমন: রাফি মার্ট" /></div>
          <div className="space-y-2"><Label>স্টোরের ঠিকানা</Label><Textarea rows={2} value={store.store_address} onChange={(e) => setStore((s) => ({ ...s, store_address: e.target.value }))} placeholder="যেমন: মিরপুর, ঢাকা" /></div>
          <Button onClick={saveStore} disabled={!!busy} className="w-fit">{busy === 'store' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}সেভ করুন</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><Truck className="h-4 w-4" />নিজস্ব কুরিয়ারে শিপিং</CardTitle>
              <CardDescription>আপনার নিজের কুরিয়ার একাউন্ট কানেক্ট করে নিজের ব্র্যান্ডে পণ্য পাঠান — এক্ষেত্রে ডেলিভারি চার্জের বদলে পণ্যের পুরো মূল্য আগে থেকেই প্রিপেইড করতে হয়।</CardDescription>
            </div>
            {!isPremium && <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" />প্রিমিয়াম প্রয়োজন</Badge>}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isPremium && (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              নিজস্ব কুরিয়ার কানেক্ট করতে হলে একটি সক্রিয় প্রিমিয়াম সাবস্ক্রিপশন প্রয়োজন। "Subscription" মেনু থেকে প্রিমিয়ামে আপগ্রেড করুন।
            </p>
          )}

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">নিজস্ব কুরিয়ারে পাঠান</p>
              <p className="text-xs text-muted-foreground">চালু থাকলে নতুন অর্ডারে ডেলিভারি চার্জের বদলে পণ্যের মূল্য রিজার্ভ হবে।</p>
            </div>
            <Switch checked={!!creds?.use_own_courier} disabled={!isPremium || busy === 'toggle'} onCheckedChange={toggleOwnCourier} />
          </div>

          <div className="space-y-3">
            {COURIERS.map(({ code, label }) => {
              const row = activeCourier(code);
              const f = form[code] || { api_key: '', api_secret: '', store_id: '' };
              return (
                <div key={code} className="rounded-md border p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{label}</p>
                    {row ? <Badge className="gap-1">কানেক্টেড</Badge> : <Badge variant="outline">কানেক্ট করা হয়নি</Badge>}
                  </div>
                  {row ? (
                    <div className="mt-2 flex items-center justify-between text-sm text-muted-foreground">
                      <span>যোগ করা হয়েছে: {new Date(row.created_at).toLocaleDateString()}</span>
                      <Button size="sm" variant="ghost" className="text-destructive" disabled={!!busy} onClick={() => removeCourier(code)}>
                        {busy === `remove-${code}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <Input placeholder="API Key" disabled={!isPremium} value={f.api_key} onChange={(e) => setForm((s) => ({ ...s, [code]: { ...f, api_key: e.target.value } }))} />
                      <Input placeholder="API Secret (যদি থাকে)" disabled={!isPremium} value={f.api_secret} onChange={(e) => setForm((s) => ({ ...s, [code]: { ...f, api_secret: e.target.value } }))} />
                      <div className="flex gap-2">
                        <Input placeholder="Store ID (যদি থাকে)" disabled={!isPremium} value={f.store_id} onChange={(e) => setForm((s) => ({ ...s, [code]: { ...f, store_id: e.target.value } }))} />
                        <Button size="sm" disabled={!isPremium || !!busy} onClick={() => saveCourier(code)}>{busy === `courier-${code}` ? <Loader2 className="h-4 w-4 animate-spin" /> : 'কানেক্ট'}</Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ResellerStoreSettings;
