/** Login, password reset, first PIN and the PIN lock. Covers the whole app until the reseller is in. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Image, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import { appCall, SITE } from '@/lib/api';
import { cleanNumber } from '@/lib/format';
import { C } from '@/ui/theme';
import { Button, Card, Field, Icon, Notice, Row, T, useUi } from '@/ui';
import { useAuth } from './AuthProvider';
import { PinPad } from './PinPad';

const logo = require('../../assets/logo.png');

export function Gate() {
  const { stage } = useAuth();
  if (stage === 'ready') return null;
  return (
    <LinearGradient colors={[C.blueDeep, C.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill}>
      <SafeAreaView style={{ flex: 1 }}>
        {stage === 'boot' && <View style={s.center}><Image source={logo} style={s.logo} resizeMode="contain" /></View>}
        {stage === 'signedOut' && <SignIn />}
        {stage === 'needsPin' && <FirstPin />}
        {stage === 'locked' && <Locked />}
      </SafeAreaView>
    </LinearGradient>
  );
}

function SignIn() {
  const { signIn, message } = useAuth();
  const [mode, setMode] = useState<'login' | 'forgot' | 'code'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (mode === 'login') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setMode('login'); setError(''); return true; });
    return () => sub.remove();
  }, [mode]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(''); setInfo('');
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const submit = () => run(async () => {
    if (mode === 'login') { await signIn(email, password); return; }
    if (mode === 'forgot') {
      await appCall('password/code', { email: email.trim() });
      setMode('code'); setPassword(''); setInfo('এই ইমেইলে রিসেলার অ্যাকাউন্ট থাকলে ৬ সংখ্যার কোড পাঠানো হয়েছে।');
      return;
    }
    await appCall('password/reset', { email: email.trim(), code, password });
    setMode('login'); setPassword(''); setCode(''); setInfo('পাসওয়ার্ড বদলেছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।');
  });
  const ready = mode === 'login' ? !!email.trim() && !!password : mode === 'forgot' ? !!email.trim() : code.length === 6 && password.length >= 6;

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
        <Image source={logo} style={s.logo} resizeMode="contain" accessibilityLabel="Aziz Bazar Reseller" />
        <Card style={{ padding: 20, gap: 14 }}>
          <View style={{ gap: 2 }}>
            <T size={20} weight="800">{mode === 'login' ? 'Reseller login' : 'Reset password'}</T>
            <T color={C.muted}>{mode === 'login' ? 'আপনার অনুমোদিত রিসেলার অ্যাকাউন্ট দিয়ে ঢুকুন।' : mode === 'forgot' ? 'অ্যাকাউন্টের ইমেইল দিন, কোড পাঠানো হবে।' : 'ইমেইলের কোড ও নতুন পাসওয়ার্ড দিন।'}</T>
          </View>
          {!!message && mode === 'login' && !error && <Notice tone="amber" title={message} />}
          {!!info && <Notice tone="green" title={info} />}
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" editable={mode !== 'code'} />
          {mode === 'code' && <Field label="6-digit code" value={code} onChangeText={(v) => setCode(cleanNumber(v).slice(0, 6))} keyboardType="number-pad" maxLength={6} />}
          {mode !== 'forgot' && (
            <Field label={mode === 'code' ? 'New password (min 6)' : 'Password'} value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
              autoComplete={mode === 'code' ? 'new-password' : 'current-password'} onSubmitEditing={() => ready && submit()}
              right={<Pressable accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} hitSlop={10} onPress={() => setShow(!show)}><Icon name={show ? 'eye-off-outline' : 'eye-outline'} color={C.muted} /></Pressable>} />
          )}
          {!!error && <Notice tone="red" title={error} />}
          <Button title={mode === 'login' ? 'Login' : mode === 'forgot' ? 'Send code' : 'Set new password'} onPress={submit} busy={busy} disabled={!ready} />
          <Button kind="plain" title={mode === 'login' ? 'Forgot password?' : 'Back to login'} onPress={() => { setMode(mode === 'login' ? 'forgot' : 'login'); setError(''); setInfo(''); }} />
        </Card>
        <Pressable onPress={() => Linking.openURL(`${SITE}/reseller/register`)}>
          <T center size={13} color="#CFE0FF">শুধু অনুমোদিত রিসেলারদের জন্য। রিসেলার হতে ওয়েবসাইটে আবেদন করুন →</T>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Right after the password: choose a PIN twice, then optionally turn on the fingerprint. */
function FirstPin() {
  const { setFirstPin, setBiometric, signOut } = useAuth();
  const { confirm } = useUi();
  const first = useRef('');
  const [again, setAgain] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const enter = async (pin: string) => {
    setError('');
    if (!again) {
      if (/^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123'].includes(pin)) { setError('এত সহজ PIN দেওয়া যাবে না।'); return; }
      first.current = pin; setAgain(true); return;
    }
    if (pin !== first.current) { setAgain(false); setError('দুইবারের PIN মেলেনি। আবার দিন।'); return; }
    setBusy(true);
    try {
      const canScan = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (canScan && (await confirm({ title: 'Fingerprint unlock?', text: 'PIN না লিখে আঙুলের ছাপ দিয়ে অ্যাপ খুলতে চান?', yes: 'Turn on' }))) await setBiometric(true, pin);
      await setFirstPin(pin);
    } catch (e) { setError((e as Error).message); setAgain(false); } finally { setBusy(false); }
  };

  return (
    <View style={s.center}>
      <PinPad key={again ? 'again' : 'new'} title={again ? 'Confirm PIN' : 'Set a 4-digit PIN'} subtitle={again ? 'PIN টি আবার দিন' : 'পরের বার পাসওয়ার্ড লাগবে না, শুধু এই PIN'} error={error} busy={busy} onDone={enter} />
      <Pressable onPress={signOut} style={s.link}><T color="#CFE0FF" weight="700">Cancel</T></Pressable>
    </View>
  );
}

function Locked() {
  const { me, unlock, unlockWithFingerprint, biometric, signOut } = useAuth();
  const { confirm } = useUi();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The back button must not move the screens hidden behind the lock.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { BackHandler.exitApp(); return true; });
    return () => sub.remove();
  }, []);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError((e as Error).message); setAttempt((n) => n + 1); } finally { setBusy(false); }
  }, []);
  // Offer the fingerprint as soon as the lock appears, and again every time the app comes back to the front:
  // cancelling it once (wet or dirty finger) must not switch it off.
  const scanning = useRef(false);
  const scan = useCallback(async () => {
    if (scanning.current) return;
    scanning.current = true;
    try { await run(unlockWithFingerprint); } finally { scanning.current = false; }
  }, [run, unlockWithFingerprint]);
  useEffect(() => {
    if (!biometric) return;
    let away = false;
    const ask = () => setTimeout(() => { if (AppState.currentState === 'active') void scan(); }, 300);
    let timer = ask();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') away = true;
      else if (st === 'active' && away) { away = false; clearTimeout(timer); timer = ask(); }
    });
    return () => { clearTimeout(timer); sub.remove(); };
  }, [biometric, scan]);

  const forgot = async () => {
    if (await confirm({ title: 'Forgot PIN?', text: 'পাসওয়ার্ড দিয়ে আবার লগইন করে নতুন PIN সেট করতে হবে।', yes: 'Login again' })) await signOut();
  };

  return (
    <View style={s.center}>
      <Image source={logo} style={{ width: 120, height: 120 }} resizeMode="contain" />
      <PinPad key={attempt} title={me?.business_name || 'Enter PIN'} subtitle="Enter your PIN" error={error} busy={busy}
        onDone={(pin) => run(() => unlock(pin))}
        extra={biometric ? { icon: 'finger-print', label: 'Unlock with fingerprint', onPress: () => void scan() } : undefined} />
      {biometric && (
        <Pressable accessibilityRole="button" onPress={() => void scan()} style={s.finger}>
          <Icon name="finger-print" size={20} color={C.white} /><T color={C.white} weight="700">ফিঙ্গারপ্রিন্ট দিয়ে খুলুন</T>
        </Pressable>
      )}
      <Row style={s.link}><Pressable onPress={forgot} hitSlop={10}><T color="#CFE0FF" weight="700">Forgot PIN?</T></Pressable></Row>
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20, gap: 18 },
  logo: { width: 190, height: 190, alignSelf: 'center', borderRadius: 40 },
  link: { marginTop: 4, padding: 8 },
  finger: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#ffffff66', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },
});
