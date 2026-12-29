/** The app's building blocks: screens, cards, buttons, fields, sheets and messages. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { C, R, TONE, shadow, type ToneName } from './theme';

export type IconName = keyof typeof Ionicons.glyphMap;
export const Icon = ({ name, size = 20, color = C.ink }: { name: IconName; size?: number; color?: string }) => <Ionicons name={name} size={size} color={color} />;

export const T = ({ children, size = 14, weight = '400', color = C.ink, center, lines, style }: {
  children: ReactNode; size?: number; weight?: '400' | '500' | '600' | '700' | '800'; color?: string; center?: boolean; lines?: number; style?: StyleProp<any>;
}) => <Text numberOfLines={lines} style={[{ fontSize: size, fontWeight: weight, color, textAlign: center ? 'center' : undefined }, style]}>{children}</Text>;

export const Row = ({ children, style, gap = 8, between }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number; between?: boolean }) =>
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap, justifyContent: between ? 'space-between' : undefined }, style]}>{children}</View>;

export const Card = ({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) => onPress
  ? <Pressable accessibilityRole="button" onPress={onPress} android_ripple={{ color: '#0A55E014' }} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }, style]}>{children}</Pressable>
  : <View style={[s.card, style]}>{children}</View>;

export function Button({ title, onPress, kind = 'primary', icon, busy, disabled, small, style }: {
  title: string; onPress: () => void; kind?: 'primary' | 'blue' | 'outline' | 'danger' | 'plain'; icon?: IconName; busy?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const bg = kind === 'primary' ? C.orange : kind === 'blue' ? C.blue : kind === 'outline' || kind === 'danger' ? C.white : 'transparent';
  const fg = kind === 'primary' || kind === 'blue' ? C.white : kind === 'danger' ? C.red : C.blue;
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress}
      android_ripple={{ color: '#ffffff33' }}
      style={({ pressed }) => [s.button, small && s.buttonSmall, { backgroundColor: bg, borderWidth: kind === 'outline' || kind === 'danger' ? 1 : 0, borderColor: kind === 'danger' ? '#F2C4C4' : C.line, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <>
        {icon && <Icon name={icon} size={small ? 16 : 19} color={fg} />}
        <T size={small ? 13 : 16} weight="700" color={fg}>{title}</T>
      </>}
    </Pressable>
  );
}

export function Field({ label, hint, error, right, style, ...props }: TextInputProps & { label?: string; hint?: string; error?: string; right?: ReactNode }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label && <T size={13} weight="600" color={C.muted}>{label}</T>}
      <View style={[s.input, focus && { borderColor: C.blue }, !!error && { borderColor: C.red }, props.multiline && { alignItems: 'flex-start' }, style as StyleProp<ViewStyle>]}>
        <TextInput accessibilityLabel={label ?? props.placeholder} testID={label ?? props.placeholder} placeholderTextColor={C.faint} {...props}
          onFocus={(e) => { setFocus(true); props.onFocus?.(e); }} onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
          style={[{ flex: 1, fontSize: 16, color: C.ink, paddingVertical: 12, outlineStyle: 'none' } as any, props.multiline && { minHeight: 84, textAlignVertical: 'top' }]} />
        {right}
      </View>
      {error ? <T size={12} color={C.red}>{error}</T> : hint ? <T size={12} color={C.faint}>{hint}</T> : null}
    </View>
  );
}

export const Badge = ({ text, tone = 'gray', icon }: { text: string; tone?: ToneName; icon?: IconName }) => (
  <View style={[s.badge, { backgroundColor: TONE[tone].bg }]}>
    {icon && <Icon name={icon} size={12} color={TONE[tone].fg} />}
    <T size={11} weight="700" color={TONE[tone].fg} style={{ flexShrink: 1 }}>{text}</T>
  </View>
);

export const Chip = ({ label, on, onPress, count }: { label: string; on: boolean; onPress: () => void; count?: number }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
    style={[s.chip, on && { backgroundColor: C.blue, borderColor: C.blue }]}>
    <T size={13} weight="600" color={on ? C.white : C.ink}>{label}</T>
    {count !== undefined && <T size={12} weight="700" color={on ? '#CFE0FF' : C.faint}>{String(count)}</T>}
  </Pressable>
);
/** A row of chips that scrolls sideways. */
export const Chips = ({ children }: { children: ReactNode }) => <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingRight: 16 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>;

export const IconTile = ({ name, tone = 'blue', size = 40 }: { name: IconName; tone?: ToneName; size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: TONE[tone].bg, alignItems: 'center', justifyContent: 'center' }}>
    <Icon name={name} size={size * 0.5} color={TONE[tone].fg} />
  </View>
);

export const Line = ({ label, value, strong, color }: { label: string; value: string; strong?: boolean; color?: string }) => (
  <Row between gap={12} style={{ alignItems: 'flex-start' }}>
    <T size={13} color={strong ? C.ink : C.muted} weight={strong ? '700' : '400'} style={{ flexShrink: 1 }}>{label}</T>
    <T size={strong ? 15 : 13} weight={strong ? '800' : '600'} color={color ?? C.ink} style={{ flexShrink: 0, textAlign: 'right' }}>{value}</T>
  </Row>
);

export const Loading = () => <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator size="large" color={C.blue} /></View>;

export const Empty = ({ icon = 'file-tray-outline', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) => (
  <View style={{ padding: 32, alignItems: 'center', gap: 8 }}>
    <IconTile name={icon} tone="gray" size={56} />
    <T size={16} weight="700" center>{title}</T>
    {text && <T color={C.muted} center>{text}</T>}
    {action}
  </View>
);

/** Shown when loading failed and there is nothing saved to show. */
export const Failed = ({ error, retry }: { error: unknown; retry: () => void }) =>
  <Empty icon="cloud-offline-outline" title="Could not load" text={(error as Error)?.message} action={<Button small kind="outline" title="Try again" onPress={retry} />} />;

export const Notice = ({ tone = 'amber', title, text, action, onPress, icon }: { tone?: ToneName; title: string; text?: string; action?: string; onPress?: () => void; icon?: IconName }) => (
  <Pressable disabled={!onPress} onPress={onPress} style={[s.notice, { backgroundColor: TONE[tone].bg }]}>
    {icon && <Icon name={icon} size={20} color={TONE[tone].fg} />}
    <View style={{ flex: 1, gap: 2 }}>
      <T weight="700">{title}</T>
      {text && <T size={13} color={C.muted}>{text}</T>}
    </View>
    {action && <T size={13} weight="800" color={C.blue}>{action}</T>}
  </Pressable>
);

/** One app screen: top bar with back button, scrolling body, pull to refresh, optional fixed footer. */
export function Screen({ title, back, right, children, onRefresh, footer, scroll = true, header }: {
  title?: string; back?: boolean; right?: ReactNode; children: ReactNode; onRefresh?: () => unknown; footer?: ReactNode; scroll?: boolean; header?: ReactNode;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const insets = useSafeAreaInsets();
  const refresh = onRefresh && (async () => { setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'left', 'right']}>
      {title !== undefined && (
        <View style={s.bar}>
          {back && <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.barBack}><Icon name="chevron-back" size={24} /></Pressable>}
          <T size={19} weight="800" lines={1} style={{ flex: 1 }}>{title}</T>
          {right}
        </View>
      )}
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 + (footer || !back ? 0 : insets.bottom) }}
            refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[C.blue]} tintColor={C.blue} /> : undefined}>
            {children}
          </ScrollView>
        ) : <View style={{ flex: 1 }}>{children}</View>}
        {footer && <View style={[s.footer, { paddingBottom: 12 + (back ? insets.bottom : 0) }]}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Popup: a rounded card in the middle of the screen, with the app still visible around it. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { toastView } = useContext(Ui);
  // A sheet is its own window on Android: it must disappear while the app is locked.
  const { stage } = useAuth();
  return (
    <Modal visible={open && stage === 'ready'} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={[s.popupArea, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <Pressable accessibilityLabel="Close popup background" style={[StyleSheet.absoluteFill, { backgroundColor: '#0E153066' }]} onPress={onClose} />
        <View style={s.sheet}>
          <Row between style={s.popupHead}>
            <T size={17} weight="800" style={{ flex: 1 }}>{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={s.popupClose}><Icon name="close" size={20} color={C.muted} /></Pressable>
          </Row>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 16 }}>{children}</ScrollView>
        </View>
        {toastView}
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------------------------------------------------------------- toast & confirm
interface Ask { title: string; text?: string; yes?: string; danger?: boolean }
const Ui = createContext<{ toast: (m: string, bad?: boolean) => void; confirm: (a: Ask) => Promise<boolean>; toastView: ReactNode }>({ toast: () => {}, confirm: async () => false, toastView: null });
export const useUi = () => useContext(Ui);

export function UiProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [ask, setAsk] = useState<(Ask & { done: (v: boolean) => void }) | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const insets = useSafeAreaInsets();
  const toast = useCallback((text: string, bad = false) => {
    clearTimeout(timer.current);
    setMsg({ text, bad });
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    timer.current = setTimeout(() => Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), bad ? 4200 : 2600);
  }, [fade]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((done) => setAsk({ ...a, done })), []);
  const answer = (v: boolean) => { ask?.done(v); setAsk(null); };
  const toastView = msg ? (
    <Animated.View accessibilityLiveRegion="polite" pointerEvents="none" style={[s.toast, { top: insets.top + 8, opacity: fade, backgroundColor: msg.bad ? C.red : C.ink }]}>
      <Icon name={msg.bad ? 'alert-circle' : 'checkmark-circle'} size={18} color={C.white} />
      <T color={C.white} weight="600" style={{ flexShrink: 1 }}>{msg.text}</T>
    </Animated.View>
  ) : null;
  return (
    <Ui.Provider value={{ toast, confirm, toastView }}>
      {children}
      {toastView}
      <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => answer(false)} statusBarTranslucent>
        <View style={s.dialogBack}>
          <View style={s.dialog}>
            <T size={17} weight="800">{ask?.title}</T>
            {ask?.text && <T color={C.muted}>{ask.text}</T>}
            <Row style={{ marginTop: 8, gap: 10 }}>
              <Button style={{ flex: 1 }} kind="outline" title="Cancel" onPress={() => answer(false)} />
              <Button style={{ flex: 1 }} kind={ask?.danger ? 'danger' : 'blue'} title={ask?.yes ?? 'OK'} onPress={() => answer(true)} />
            </Row>
          </View>
        </View>
      </Modal>
    </Ui.Provider>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: C.line, ...shadow },
  button: { minHeight: 52, borderRadius: R.md, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonSmall: { minHeight: 38, paddingHorizontal: 14, borderRadius: R.sm },
  input: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.white, borderWidth: 1.5, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 14 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4, maxWidth: '100%' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: R.md, padding: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 56 },
  barBack: { marginLeft: -6, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line },
  popupArea: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  sheet: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: C.bg, borderRadius: 24, overflow: 'hidden', elevation: 12 },
  popupHead: { backgroundColor: C.white, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  popupClose: { width: 32, height: 32, borderRadius: R.pill, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', left: 16, right: 16, borderRadius: R.md, padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center', zIndex: 100, elevation: 8 },
  dialogBack: { flex: 1, backgroundColor: '#0E153080', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: C.white, borderRadius: 24, padding: 20, gap: 10, width: '100%', maxWidth: 380, alignSelf: 'center' },
});
