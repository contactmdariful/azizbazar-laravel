import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { persister, queryClient } from '@/lib/query';
import { APP_VERSION } from '@/lib/api';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { Gate } from '@/auth/Gate';
import { CartProvider } from '@/lib/cart';
import { UiProvider } from '@/ui';
import { PayProvider } from '@/ui/PayScreen';
import { UpdateNotice } from '@/ui/UpdateNotice';
import { C } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 24 * 3600_000, buster: APP_VERSION }}>
        <AuthProvider>
          <CartProvider>
            <UiProvider>
              <PayProvider>
                <App />
              </PayProvider>
            </UiProvider>
          </CartProvider>
        </AuthProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Screens exist only after the first successful unlock; the lock covers them without losing what was typed. */
function App() {
  const { stage, userId } = useAuth();
  useEffect(() => { if (stage !== 'boot') void SplashScreen.hideAsync().catch(() => {}); }, [stage]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style={stage === 'ready' ? 'dark' : 'light'} />
      {userId && stage !== 'signedOut' && stage !== 'needsPin' && (
        <Unlocked key={userId} />
      )}
      <Gate />
      {stage === 'ready' && <UpdateNotice />}
    </View>
  );
}

/** Keeps the screens mounted once opened, so locking and unlocking returns to the same place. */
function Unlocked() {
  const { stage } = useAuth();
  const [opened, setOpened] = useState(stage === 'ready');
  useEffect(() => { if (stage === 'ready') setOpened(true); }, [stage]);
  if (!opened) return null;
  return (
    <View style={{ flex: 1 }} importantForAccessibility={stage === 'ready' ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={stage !== 'ready'}>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: C.bg } }} />
    </View>
  );
}
