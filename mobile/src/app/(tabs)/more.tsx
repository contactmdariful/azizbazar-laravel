import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { APP_VERSION } from '@/lib/api';
import { C } from '@/ui/theme';
import { Button, Card, Icon, IconTile, Row, Screen, T, useUi, type IconName } from '@/ui';
import type { ToneName } from '@/ui/theme';

const GROUPS: { title: string; items: { label: string; icon: IconName; tone: ToneName; to: Href }[] }[] = [
  { title: 'Money', items: [
    { label: 'Balance & top up', icon: 'wallet-outline', tone: 'blue', to: '/wallet' },
    { label: 'Payout accounts', icon: 'card-outline', tone: 'green', to: '/payouts' },
  ] },
  { title: 'Sell & grow', items: [
    { label: 'Website orders', icon: 'globe-outline', tone: 'violet', to: '/website-orders' },
    { label: 'Landing pages', icon: 'document-outline', tone: 'red', to: '/landing' },
    { label: 'Reports', icon: 'bar-chart-outline', tone: 'amber', to: '/reports' },
    { label: 'Fraud checker', icon: 'shield-checkmark-outline', tone: 'green', to: '/fraud' },
  ] },
  { title: 'Setup', items: [
    { label: 'Plan & billing', icon: 'ribbon-outline', tone: 'violet', to: '/plan' },
    { label: 'Courier setup', icon: 'bicycle-outline', tone: 'orange', to: '/courier' },
    { label: 'Store & branding', icon: 'storefront-outline', tone: 'blue', to: '/store' },
    { label: 'API & integrations', icon: 'key-outline', tone: 'gray', to: '/api-access' },
  ] },
  { title: 'Help & account', items: [
    { label: 'Rules & policies', icon: 'document-text-outline', tone: 'red', to: '/rules' },
    { label: 'Tutorials', icon: 'play-circle-outline', tone: 'violet', to: '/tutorials' },
    { label: 'Support', icon: 'help-buoy-outline', tone: 'green', to: '/support' },
    { label: 'Account', icon: 'person-circle-outline', tone: 'orange', to: '/account' },
    { label: 'App settings', icon: 'settings-outline', tone: 'gray', to: '/settings' },
  ] },
];

export default function More() {
  const { me, lock, signOut } = useAuth();
  const { confirm } = useUi();
  return (
    <Screen title="More">
      <Card onPress={() => router.push('/account')}>
        <Row gap={12}>
          <IconTile name="person" tone="blue" size={48} />
          <View style={{ flex: 1 }}><T weight="800" size={16}>{me?.business_name}</T><T size={12} color={C.muted}>{me?.full_name} · {me?.phone}</T></View>
          <Icon name="chevron-forward" color={C.faint} />
        </Row>
      </Card>
      {GROUPS.map((g) => (
        <View key={g.title} style={{ gap: 8 }}>
          <T size={12} weight="800" color={C.muted}>{g.title.toUpperCase()}</T>
          <Card style={{ padding: 4, gap: 0 }}>
            {g.items.map((i, k) => (
              <Pressable key={i.label} accessibilityRole="button" onPress={() => router.push(i.to)} android_ripple={{ color: '#0A55E014' }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderTopWidth: k ? 1 : 0, borderTopColor: C.line }}>
                <IconTile name={i.icon} tone={i.tone} size={36} />
                <T weight="600" size={15} style={{ flex: 1 }}>{i.label}</T>
                <Icon name="chevron-forward" color={C.faint} size={18} />
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
      <Button kind="outline" icon="lock-closed-outline" title="Lock app" onPress={lock} />
      <Button kind="danger" icon="log-out-outline" title="Log out from this phone" onPress={async () => { if (await confirm({ title: 'Log out?', text: 'পরের বার ইমেইল ও পাসওয়ার্ড লাগবে।', yes: 'Log out', danger: true })) await signOut(); }} />
      <T size={12} color={C.faint} center>AB Reseller {APP_VERSION}</T>
    </Screen>
  );
}
