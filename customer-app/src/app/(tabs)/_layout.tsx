import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart } from '@/lib/cart';
import { C } from '@/ui/theme';
import { Icon, T, type IconName } from '@/ui';

const icon = (on: IconName, off: IconName, badge = 0) => ({ focused, color }: { focused: boolean; color: any }) => (
  <View>
    <Icon name={focused ? on : off} size={23} color={String(color)} />
    {badge > 0 && <View style={s.badge}><T size={10} weight="800" color={C.white}>{badge}</T></View>}
  </View>
);

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { count } = useCart();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: C.blue, tabBarInactiveTintColor: C.faint, tabBarHideOnKeyboard: true,
      tabBarStyle: { height: 64 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 6, backgroundColor: C.white, borderTopColor: C.line },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'হোম', tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="shop" options={{ title: 'শপ', tabBarIcon: icon('grid', 'grid-outline') }} />
      <Tabs.Screen name="cart" options={{ title: 'কার্ট', tabBarIcon: icon('cart', 'cart-outline', count) }} />
      <Tabs.Screen name="orders" options={{ title: 'অর্ডার', tabBarIcon: icon('receipt', 'receipt-outline') }} />
      <Tabs.Screen name="account" options={{ title: 'অ্যাকাউন্ট', tabBarIcon: icon('person', 'person-outline') }} />
    </Tabs>
  );
}
const s = StyleSheet.create({ badge: { position: 'absolute', top: -6, right: -12, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.orange, alignItems: 'center', justifyContent: 'center' } });
