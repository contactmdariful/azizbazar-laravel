import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { fn, imageUrl, publicFile, upload } from '@/lib/api';
import { useReseller } from '@/lib/data';
import { useAction } from '@/lib/useAction';
import { useAuth } from '@/auth/AuthProvider';
import { pickImage } from '@/lib/pickImage';
import { C, R } from '@/ui/theme';
import { Button, Card, Field, Icon, Loading, Screen, T } from '@/ui';

export default function Store() {
  const me = useReseller();
  const { userId } = useAuth();
  const { run, busy } = useAction();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const r = me.data;
  useEffect(() => { if (r) { setName(r.store_name ?? ''); setAddress(r.store_address ?? ''); } }, [r?.store_name, r?.store_address]);
  if (!r) return <Screen title="Store & branding" back><Loading /></Screen>;
  const save = (extra: Record<string, unknown> = {}) => fn('manage-resellers', { action: 'store_settings_update', store_name: name, store_address: address, ...extra });
  const logo = () => run('logo', async () => {
    const file = await pickImage();
    if (!file) return;
    // Each reseller writes only inside their own folder of the public reseller-logos bucket.
    const path = await upload('reseller-logos', `${userId}/store-logo-${Date.now()}.${file.ext}`, file);
    await save({ store_logo_url: publicFile('reseller-logos', path) });
  });
  return (
    <Screen title="Store & branding" back onRefresh={me.refetch}>
      <Card style={{ alignItems: 'center' }}>
        <View style={{ width: 96, height: 96, borderRadius: R.lg, backgroundColor: C.bg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {r.store_logo_url ? <Image source={{ uri: imageUrl(r.store_logo_url) }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="storefront-outline" size={36} color={C.faint} />}
        </View>
        <Button small kind="outline" icon="image-outline" title="Upload logo" busy={busy === 'logo'} onPress={logo} />
        <T size={12} color={C.muted}>JPG, PNG or WebP, up to 2 MB</T>
      </Card>
      <Card>
        <Field label="Store name" value={name} onChangeText={setName} placeholder="e.g. Rafi Mart" />
        <Field label="Store address" value={address} onChangeText={setAddress} multiline placeholder="e.g. Mirpur, Dhaka" />
        <Button title="Save" busy={busy === 'save'} onPress={() => run('save', () => save(), 'Store details saved')} />
      </Card>
    </Screen>
  );
}
