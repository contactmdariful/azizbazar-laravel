import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { taka } from '@/lib/format';
import { Button, Card, IconTile, Line, Notice, Screen, T } from '@/ui';
import { C } from '@/ui/theme';

export default function Success() {
  const { number, total, paid } = useLocalSearchParams<{ number: string; total: string; paid?: string }>();
  return (
    <Screen title="">
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 24 }}>
        <IconTile name="checkmark-circle" tone="green" size={96} />
        <T size={22} weight="800" center>ধন্যবাদ! অর্ডার পেয়েছি</T>
        <T color={C.muted} center>আমরা শীঘ্রই ফোন করে কনফার্ম করব।</T>
      </View>
      <Card>
        <Line label="অর্ডার নম্বর" value={String(number)} strong />
        <Line label="মোট" value={taka(Number(total))} />
      </Card>
      {paid === 'paid' && <Notice tone="green" icon="checkmark-circle" title="অগ্রিম পেমেন্ট পাওয়া গেছে" />}
      {paid === 'pending' && <Notice icon="time-outline" title="অগ্রিম পেমেন্ট বাকি আছে" text="অর্ডারের পাতা থেকে পেমেন্ট করতে পারবেন।" />}
      <Button kind="blue" title="অর্ডার দেখুন" onPress={() => { router.replace('/orders'); router.push(`/order/${number}`); }} />
      <Button kind="outline" title="আরও কেনাকাটা করুন" onPress={() => router.replace('/')} />
    </Screen>
  );
}
