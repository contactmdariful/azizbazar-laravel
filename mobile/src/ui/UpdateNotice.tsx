import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { APP_VERSION, SITE } from '@/lib/api';
import { isNewer } from '@/lib/version';
import { Button, IconTile, Sheet, T } from '@/ui';
import { C } from './theme';

/** Tells the reseller when a newer app is published on the website. */
export function UpdateNotice() {
  const [closed, setClosed] = useState(false);
  const { data } = useQuery({
    queryKey: ['app-release'], staleTime: 6 * 3600_000, retry: false,
    queryFn: async () => {
      try { const r = await fetch(`${SITE}/downloads/ab-reseller.json`, { headers: { 'Cache-Control': 'no-cache' } }); return r.ok ? ((await r.json()) as { version: string; apk: string }) : null; } catch { return null; }
    },
  });
  if (!data || closed || !isNewer(data.version, APP_VERSION) || !data.apk?.startsWith('/downloads/')) return null;
  return (
    <Sheet open onClose={() => setClosed(true)} title="New version available">
      <View style={{ alignSelf: 'center' }}><IconTile name="rocket-outline" tone="orange" size={64} /></View>
      <T center color={C.muted}>{`AB Reseller ${data.version} পাওয়া যাচ্ছে। ডাউনলোড করে ইনস্টল করুন — আপনার লগইন থেকে যাবে।`}</T>
      <Button title="Download update" icon="download-outline" onPress={() => Linking.openURL(`${SITE}${data.apk}`)} />
      <Button title="Later" kind="plain" onPress={() => setClosed(true)} />
    </Sheet>
  );
}
