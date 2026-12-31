import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { persister, queryClient } from '@/lib/query';
import { APP_VERSION, loadSession } from '@/lib/api';
import { CartProvider } from '@/lib/cart';
import { UiProvider } from '@/ui';
import { PayProvider } from '@/ui/PayScreen';
import { UpdateNotice } from '@/ui/UpdateNotice';
import { C } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useEffect(() => { void loadSession().finally(() => SplashScreen.hideAsync().catch(() => {})); }, []);
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 24 * 3600_000, buster: APP_VERSION,
        dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === 'success' && !['my-orders', 'order', 'profile'].includes(String(q.queryKey[0])) } }}>
        <CartProvider>
          <UiProvider>
            <PayProvider>
              <StatusBar style="dark" />
              <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: C.bg } }} />
              <UpdateNotice />
            </PayProvider>
          </UiProvider>
        </CartProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
