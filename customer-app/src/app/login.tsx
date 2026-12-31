import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { fn, login, setSession } from '@/lib/api';
import { PHONE, loginEmail } from '@/lib/rules';
import { Button, Card, Chip, Field, Row, Screen, T, useUi } from '@/ui';
import { C } from '@/ui/theme';

type Mode = 'password' | 'code' | 'reset' | 'set';

export default function Login() {
  const { toast } = useUi();
  const [mode, setMode] = useState<Mode>('password');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);

  const change = (m: Mode) => { setMode(m); setSent(false); setCode(''); setPassword(''); };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  const goodPhone = () => { if (PHONE.test(phone.trim())) return true; toast('সঠিক মোবাইল নম্বর দিন', true); return false; };
  const done = () => { toast('লগইন হয়েছে'); if (router.canGoBack()) router.back(); else router.replace('/account'); };

  const send = (channel?: 'whatsapp') => goodPhone() && run(async () => {
    const r = await fn<any>('customer-auth', { action: 'send-otp', phone: phone.trim(), ...(channel ? { channel } : {}) });
    if (!r?.success) throw new Error(r?.error || 'কোড পাঠানো যায়নি');
    setSent(true); setWait(60); if (!channel) setWhatsapp(!!r.whatsapp_available);
    toast('কোড পাঠানো হয়েছে');
  });
  const passwordLogin = () => goodPhone() && run(async () => {
    const digits = phone.replace(/\D/g, '');
    await login(digits, loginEmail(digits), password);
    done();
  });
  const verify = () => run(async () => {
    const r = await fn<any>('customer-auth', { action: 'verify-otp', phone: phone.trim(), otp: code.trim() });
    if (!r?.success || !r.session) throw new Error(r?.error || 'কোড সঠিক নয়');
    await setSession({ access_token: r.session.access_token, refresh_token: r.session.refresh_token, expires_at: r.session.expires_at, phone: phone.replace(/\D/g, '') });
    if (r.needs_password_setup) { setMode('set'); setPassword(''); } else done();
  });
  const savePassword = () => run(async () => {
    if (password.length < 6) throw new Error('পাসওয়ার্ড অন্তত ৬ অক্ষরের দিন');
    await fn('customer-auth', { action: 'set-password', password });
    done();
  });
  const reset = () => run(async () => {
    if (password.length < 6) throw new Error('পাসওয়ার্ড অন্তত ৬ অক্ষরের দিন');
    await fn('customer-auth', { action: 'reset-password', phone: phone.trim(), otp: code.trim(), new_password: password });
    toast('পাসওয়ার্ড বদলেছে। এখন লগইন করুন।'); change('password');
  });

  const phoneField = <Field label="মোবাইল নম্বর" testID="login-phone" value={phone} onChangeText={(v) => { setPhone(v); setSent(false); }} keyboardType="phone-pad" placeholder="01XXXXXXXXX" />;
  const codeField = <Field label="৬ সংখ্যার কোড" testID="code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />;
  const resend = (
    <View style={{ gap: 8 }}>
      <Button small kind="plain" title={wait > 0 ? `আবার পাঠান (${wait})` : 'আবার কোড পাঠান'} disabled={wait > 0} onPress={() => void send()} />
      {whatsapp && <Button small kind="outline" icon="logo-whatsapp" title="WhatsApp-এ কোড নিন" disabled={wait > 0} onPress={() => void send('whatsapp')} />}
    </View>
  );

  return (
    <Screen title={mode === 'set' ? 'পাসওয়ার্ড দিন' : mode === 'reset' ? 'পাসওয়ার্ড রিসেট' : 'লগইন'} back>
      {(mode === 'password' || mode === 'code') && (
        <Row gap={8}>
          <Chip label="পাসওয়ার্ড দিয়ে" on={mode === 'password'} onPress={() => change('password')} />
          <Chip label="SMS কোড দিয়ে" on={mode === 'code'} onPress={() => change('code')} />
        </Row>
      )}
      <Card>
        {mode === 'password' && <>
          {phoneField}
          <Field label="পাসওয়ার্ড" testID="password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          <Button title="লগইন" busy={busy} onPress={() => void passwordLogin()} />
          <Button small kind="plain" title="পাসওয়ার্ড ভুলে গেছেন?" onPress={() => change('reset')} />
          <T size={12} color={C.muted} center>প্রথমবার? "SMS কোড দিয়ে" লগইন করুন।</T>
        </>}
        {mode === 'code' && <>
          {phoneField}
          {sent && codeField}
          <Button title={sent ? 'যাচাই করুন' : 'কোড পাঠান'} busy={busy} onPress={() => void (sent ? verify() : send())} />
          {sent && resend}
        </>}
        {mode === 'reset' && <>
          {phoneField}
          {sent && <>{codeField}<Field label="নতুন পাসওয়ার্ড" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" /></>}
          <Button title={sent ? 'পাসওয়ার্ড বদলান' : 'কোড পাঠান'} busy={busy} onPress={() => void (sent ? reset() : send())} />
          {sent && resend}
          <Button small kind="plain" title="লগইনে ফিরুন" onPress={() => change('password')} />
        </>}
        {mode === 'set' && <>
          <T color={C.muted}>পরের বার সহজে লগইন করতে একটি পাসওয়ার্ড দিন।</T>
          <Field label="নতুন পাসওয়ার্ড" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          <Button title="সেভ করুন" busy={busy} onPress={() => void savePassword()} />
          <Button small kind="plain" title="পরে" onPress={done} />
        </>}
      </Card>
    </Screen>
  );
}
