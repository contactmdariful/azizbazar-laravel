import { useEffect, useState } from 'react';
import { isImageSizeOk } from '@/lib/file-size';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Loader2, Upload, Store } from 'lucide-react';
import { callManageResellers } from '@/components/admin/ResellerEditDialog';
import { PageHead } from './rui';
import { useAuth } from '@/contexts/AuthContext';

/** Store & branding: your own store name, address and logo (courier settings live in Courier setup). */
const ResellerStoreSettings = ({ reseller }: { reseller: any }) => {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [store, setStore] = useState({ store_name: '', store_address: '' });
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => { setStore({ store_name: reseller?.store_name ?? '', store_address: reseller?.store_address ?? '' }); }, [reseller]);
  const refreshReseller = () => qc.invalidateQueries({ queryKey: ['my-reseller'] });

  const saveStore = async () => {
    setBusy(true);
    try { await callManageResellers({ action: 'store_settings_update', ...store }); refreshReseller(); toast.success('Store details saved'); }
    catch (e: any) { toast.error(e.message || 'Could not save'); } finally { setBusy(false); }
  };

  const uploadLogo = async (file?: File) => {
    if (!file || !user) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast.error('Choose a JPG, PNG or WebP image'); return; }
    if (!isImageSizeOk(file)) return;
    setUploadingLogo(true);
    try {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      // Each reseller writes only inside their own folder of the public reseller-logos bucket.
      const path = `${user.id}/store-logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('reseller-logos').upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const url = supabase.storage.from('reseller-logos').getPublicUrl(path).data.publicUrl;
      await callManageResellers({ action: 'store_settings_update', ...store, store_logo_url: url });
      refreshReseller();
      toast.success('Logo updated');
    } catch (e: any) { toast.error(e.message || 'Upload failed'); } finally { setUploadingLogo(false); }
  };

  return (
    <div className="space-y-5">
      <PageHead icon={Store} tone="violet" title="Store & branding" sub="Your own store name, address and logo. You can edit these on any plan." />
      <section className="grid max-w-2xl gap-4 rounded-2xl border bg-card p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border bg-muted">
            {reseller?.store_logo_url ? <img src={reseller.store_logo_url} alt="Store logo" className="h-full w-full object-cover" /> : <Upload className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
          </div>
          <div>
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium">
              {uploadingLogo && <Loader2 className="h-4 w-4 animate-spin" />}Upload logo
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploadingLogo} onChange={(e) => { uploadLogo(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <p className="mt-1 text-xs text-muted-foreground">JPG, PNG or WebP, up to 2 MB</p>
          </div>
        </div>
        <div className="space-y-2"><Label htmlFor="st-name">Store name</Label><Input id="st-name" value={store.store_name} onChange={(e) => setStore((s) => ({ ...s, store_name: e.target.value }))} placeholder="e.g. Rafi Mart" /></div>
        <div className="space-y-2"><Label htmlFor="st-addr">Store address</Label><Textarea id="st-addr" rows={2} value={store.store_address} onChange={(e) => setStore((s) => ({ ...s, store_address: e.target.value }))} placeholder="e.g. Mirpur, Dhaka" /></div>
        <Button onClick={saveStore} disabled={busy} className="w-fit">{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
      </section>
    </div>
  );
};

export default ResellerStoreSettings;
