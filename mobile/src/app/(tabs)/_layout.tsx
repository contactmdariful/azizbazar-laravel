import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart } from '@/lib/cart';
import { C, shadow } from '@/ui/theme';
import { Icon, T, type IconName } from '@/ui';

const icon = (on: IconName, off: IconName) => ({ focused, color }: { focused: boolean; color: any }) => <Icon name={focused ? on : off} size={23} color={String(color)} />;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { count } = useCart();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: C.blue, tabBarInactiveTintColor: C.faint, tabBarHideOnKeyboard: true,
      tabBarStyle: { height: 64 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 6, backgroundColor: C.white, borderTopColor: C.line },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="products" options={{ title: 'Products', tabBarIcon: icon('grid', 'grid-outline') }} />
      <Tabs.Screen name="new" options={{
        title: 'New order',
        tabBarIcon: () => (
          <View style={s.fab}>
            <Icon name="add" size={28} color={C.white} />
            {count > 0 && <View style={s.badge}><T size={10} weight="800" color={C.white}>{count}</T></View>}
          </View>
        ),
      }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: icon('receipt', 'receipt-outline') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('menu', 'menu-outline') }} />
    </Tabs>
  );
}
const s = StyleSheet.create({ fab: { width: 46, height: 46, borderRadius: 16, marginTop: -12, backgroundColor: C.orange, alignItems: 'center', justifyContent: 'center', ...shadow }, badge: { position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' } });
