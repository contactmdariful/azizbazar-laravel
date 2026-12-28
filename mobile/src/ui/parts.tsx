/** Pieces about products and orders used on several screens. */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { imageUrl } from '@/lib/api';
import { C, type ToneName } from './theme';
import { Icon, useUi } from '@/ui';

export function Thumb({ uri, size = 56, radius = 12 }: { uri?: string | null; size?: number | '100%'; radius?: number }) {
  const [failed, setFailed] = useState(false);
  const src = imageUrl(uri);
  return (
    <View style={{ width: size, height: size === '100%' ? undefined : size, aspectRatio: 1, borderRadius: radius, overflow: 'hidden', backgroundColor: '#EEF0F6', alignItems: 'center', justifyContent: 'center' }}>
      {src && !failed
        ? <Image source={{ uri: src }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" transition={120} recyclingKey={src} onError={() => setFailed(true)} />
        : <Icon name="image-outline" color={C.faint} size={22} />}
    </View>
  );
}

/** A small button beside an order ID that copies it. */
export function CopyId({ value }: { value: string }) {
  const { toast } = useUi();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Copy order ID ${value}`} hitSlop={10}
      onPress={async () => { await Clipboard.setStringAsync(value); toast(`Copied ${value}`); }}
      style={({ pressed }) => ({ width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.blueSoft : C.white, alignItems: 'center', justifyContent: 'center' })}>
      <Icon name="copy-outline" size={15} color={C.blue} />
    </Pressable>
  );
}

export const ORDER_STATUS: Record<string, { label: string; tone: ToneName }> = {
  pending: { label: 'Pending', tone: 'orange' }, confirmed: { label: 'Confirmed', tone: 'blue' }, packaging: { label: 'Packaging', tone: 'blue' }, shipped: { label: 'Shipped', tone: 'violet' },
  delivered: { label: 'Delivered', tone: 'green' }, cancelled: { label: 'Cancelled', tone: 'gray' }, returned: { label: 'Returned', tone: 'red' },
};
export const BUCKETS: { id: string; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'pending_confirmation', label: 'Pending' }, { id: 'on_hold', label: 'On hold' }, { id: 'ready_to_ship', label: 'Ready to book' },
  { id: 'pickup_pending', label: 'Awaiting pickup' }, { id: 'in_transit', label: 'In transit' }, { id: 'delivery_pending', label: 'Delivery pending' }, { id: 'delivered', label: 'Delivered' },
  { id: 'return_in_transit', label: 'Returning' }, { id: 'returned', label: 'Returned' }, { id: 'cancelled', label: 'Cancelled' },
];
const WEB_TONE: Record<string, ToneName> = { slate: 'gray', gray: 'gray', orange: 'orange', rose: 'red', red: 'red', pink: 'red', blue: 'blue', sky: 'blue', violet: 'violet', indigo: 'violet', amber: 'amber', green: 'green', teal: 'green' };
export const toneOf = (t: string): ToneName => WEB_TONE[t] ?? 'gray';
