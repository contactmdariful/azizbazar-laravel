import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { C } from '@/ui/theme';
import { Icon, T, type IconName } from '@/ui';

/** Four dots and a big number pad. Calls onDone once four digits are in. */
export function PinPad({ title, subtitle, error, busy, onDone, extra, light }: {
  title: string; subtitle?: string; error?: string; busy?: boolean; onDone: (pin: string) => void;
  extra?: { icon: IconName; label: string; onPress: () => void }; light?: boolean;
}) {
  const [pin, setPin] = useState('');
  const fg = light ? C.ink : C.white;
  const press = (d: string) => {
    if (busy || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) setTimeout(() => { onDone(next); setPin(''); }, 90);
  };
  const Key = ({ d }: { d: string }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={d} testID={`pin-${d}`} onPress={() => press(d)} style={({ pressed }) => [s.key, { backgroundColor: light ? (pressed ? C.line : C.white) : pressed ? '#ffffff40' : '#ffffff1A' }]}>
      <T size={26} weight="600" color={fg}>{d}</T>
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', gap: 16 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <T size={20} weight="800" color={fg} center>{title}</T>
        {subtitle && <T color={light ? C.muted : '#CFE0FF'} center>{subtitle}</T>}
      </View>
      <View style={{ height: 20, flexDirection: 'row', gap: 18, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color={fg} /> : [0, 1, 2, 3].map((i) => <View key={i} style={[s.dot, { borderColor: fg, backgroundColor: i < pin.length ? (light ? C.blue : C.white) : 'transparent' }]} />)}
      </View>
      <View style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 12 }}>
        {!!error && <View style={s.error}><T size={13} weight="700" color={C.red} center>{error}</T></View>}
      </View>
      <View style={s.pad}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <Key key={d} d={d} />)}
        {extra ? <Pressable accessibilityRole="button" accessibilityLabel={extra.label} onPress={extra.onPress} style={s.key}><Icon name={extra.icon} size={32} color={fg} /></Pressable> : <View style={s.key} />}
        <Key d="0" />
        <Pressable accessibilityRole="button" accessibilityLabel="Delete" onPress={() => setPin(pin.slice(0, -1))} style={s.key}><Icon name="backspace-outline" size={28} color={fg} /></Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  pad: { width: 276, flexDirection: 'row', flexWrap: 'wrap', gap: 18, justifyContent: 'center' },
  key: { width: 76, height: 66, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  error: { backgroundColor: C.white, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
});
