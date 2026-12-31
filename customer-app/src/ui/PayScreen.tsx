/**
 * Online payment inside the app: the gateway's page in a full screen with our own header. When the gateway
 * sends the customer back to our website, the screen closes and the app gets that address.
 */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { isReturnUrl } from '@/lib/payment';
import { Icon, Row, T, useUi } from '@/ui';
import { C } from './theme';

interface Ask { url: string; back: string[]; done: (returned: string | null) => void }
type PayFn = (url: string, back: string[]) => Promise<string | null>;
const Pay = createContext<PayFn>(async () => null);
/** pay(paymentUrl, returnUrls) resolves when the payment screen closes: the return address, or null if it was closed by hand. */
export const usePay = () => useContext(Pay);

export function PayProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [host, setHost] = useState('');
  const [loading, setLoading] = useState(true);
  const finished = useRef(false);
  const { confirm } = useUi();
  const web = useRef<WebView<object>>(null);
  const canGoBack = useRef(false);

  const pay = useCallback<PayFn>((url, back) => {
    if (Platform.OS === 'web') return Linking.openURL(url).then(() => null);
    finished.current = false; canGoBack.current = false; setLoading(true); setHost('');
    return new Promise((done) => setAsk({ url, back, done }));
  }, []);

  const close = (returned: string | null) => {
    if (finished.current) return;
    finished.current = true;
    ask?.done(returned); setAsk(null);
  };
  const leave = async () => {
    if (await confirm({ title: 'পেমেন্ট বন্ধ করবেন?', text: 'টাকা পাঠিয়ে থাকলে চিন্তা নেই — পেমেন্ট নিশ্চিত হলে অর্ডারে যোগ হয়ে যাবে।', yes: 'বন্ধ করুন' })) close(null);
  };
  const returned = (url: string) => !!ask && ask.back.some((b) => isReturnUrl(url, b));
  /** false = do not load this address in the payment screen. */
  const allow = (url: string) => {
    if (returned(url)) { close(url); return false; }
    if (/^https?:|^about:blank/i.test(url)) return true;
    // bKash, Nagad and bank apps use their own links: hand those to the phone.
    Linking.openURL(url).catch(() => {});
    return false;
  };

  return (
    <Pay.Provider value={pay}>
      {children}
      <Modal visible={!!ask} animationType="slide" onRequestClose={() => (canGoBack.current ? web.current?.goBack() : void leave())}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.white }}>
          <Row style={s.bar} between>
            <View style={{ flex: 1 }}>
              <T size={16} weight="800">নিরাপদ পেমেন্ট</T>
              {!!host && <Row gap={4}><Icon name="lock-closed" size={11} color={C.green} /><T size={11} color={C.muted} lines={1}>{host}</T></Row>}
            </View>
            {loading && <ActivityIndicator color={C.blue} />}
            <Pressable accessibilityRole="button" accessibilityLabel="Close payment" hitSlop={10} onPress={() => void leave()}><Icon name="close" size={26} color={C.muted} /></Pressable>
          </Row>
          {ask && (
            <WebView<object> ref={web} source={{ uri: ask.url }} style={{ flex: 1 }} originWhitelist={['*']} javaScriptEnabled domStorageEnabled setSupportMultipleWindows={false}
              onShouldStartLoadWithRequest={(r) => allow(r.url)}
              onNavigationStateChange={(n) => {
                canGoBack.current = n.canGoBack;
                if (returned(n.url)) { close(n.url); return; }
                setHost(/^https?:\/\/([^/?#]+)/i.exec(n.url)?.[1] ?? '');
              }}
              onLoadStart={() => setLoading(true)} onLoadEnd={() => setLoading(false)} />
          )}
        </SafeAreaView>
      </Modal>
    </Pay.Provider>
  );
}

const s = StyleSheet.create({ bar: { paddingHorizontal: 16, minHeight: 56, borderBottomWidth: 1, borderBottomColor: C.line } });
