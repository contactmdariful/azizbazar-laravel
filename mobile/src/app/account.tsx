import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';
import { appCall, fn, signedUrl, upload } from '@/lib/api';
import { useReseller } from '@/lib/data';
import { useAction } from '@/lib/useAction';
import { useAuth } from '@/auth/AuthProvider';
import { pickImage } from '@/lib/pickImage';
import { cleanPhone } from '@/lib/format';
import { C } from '@/ui/theme';
import { Badge, Button, Card, Field, Icon, Loading, Row, Screen, Sheet, T } from '@/ui';

const call = async (data: Record<string, unknown>) => { const d = await fn<any>('manage-resellers', data); if (d?.success === false && d.error) throw new Error(d.error); return d; };

export default function Account() {
  const me = useReseller();
  const { userId, updateMe } = useAuth();
  const { run, busy, toast } = useAction();
  const r = me.data;
  const [p, setP] = useState({ full_name: '', phone: '', business_name: '', page_url: '', address: '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [email, setEmail] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [code, setCode] = useState('');
  const [verify, setVerify] = useState<'' | 'phone' | 'email'>('');
  useEffect(() => { if (r) setP({ full_name: r.full_name ?? '', phone: r.phone ?? '', business_name: r.business_name ?? '', page_url: r.page_url ?? '', address: r.address ?? '' }); }, [r?.full_name, r?.phone, r?.business_name, r?.page_url, r?.address]);
  const avatar = useQuery({ queryKey: ['avatar', r?.avatar_url], enabled: !!r?.avatar_url, queryFn: () => signedUrl('reseller-avatars', r!.avatar_url!) });
  if (!r) return <Screen title="Account" back><Loading /></Screen>;
  const set = (k: keyof typeof p) => (v: string) => setP((x) => ({ ...x, [k]: v }));

  const photo = () => run('photo', async () => {
    const file = await pickImage();
    if (!file) return;
    const path = await upload('reseller-avatars', `${userId}/profile-${Date.now()}.${file.ext}`, file);
    await call({ action: 'avatar_update', avatar_url: path });
    toast('Profile photo updated');
  });
  const saveProfile = () => run('profile', async () => {
    await call({ action: 'self_update', ...p });
    updateMe({ full_name: p.full_name, business_name: p.business_name, phone: p.phone });
  }, 'Profile updated');
  const askVerify = (type: 'phone' | 'email') => run(`ask-${type}`, async () => {
    const d = await fn<any>('manage-resellers', { action: type === 'phone' ? 'phone_otp_request' : 'email_verify_request' });
    if (!d.resend_in && d.error) throw new Error(d.error);
    setCode(''); setVerify(type);
  });
  const confirmVerify = () => run('verify', async () => {
    const d = await fn<any>('manage-resellers', { action: verify === 'phone' ? 'phone_otp_verify' : 'email_verify_confirm', code });
    if (!d.success) throw new Error(d.error || 'Could not verify the code');
    setVerify(''); setCode('');
  }, 'Verified');
  const changePassword = async () => {
    if (pw.next.length < 6) { toast('New password must be at least 6 characters', true); return; }
    if (pw.next !== pw.confirm) { toast('Passwords do not match', true); return; }
    if (await run('password', () => appCall('password', { current_password: pw.current, password: pw.next }, true), 'Password changed')) setPw({ current: '', next: '', confirm: '' });
  };

  return (
    <Screen title="Account" back onRefresh={me.refetch}>
      <Card style={{ alignItems: 'center' }}>
        <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: C.blueSoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {avatar.data ? <Image source={{ uri: avatar.data }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="person" size={40} color={C.blue} />}
        </View>
        <Button small kind="outline" icon="camera-outline" title="Change photo" busy={busy === 'photo'} onPress={photo} />
      </Card>
      <Card>
        <T weight="700">Profile</T>
        <Field label="Full name" value={p.full_name} onChangeText={set('full_name')} />
        <Field label="Phone" value={p.phone} onChangeText={(v) => set('phone')(cleanPhone(v))} keyboardType="phone-pad" />
        <Field label="Business name" value={p.business_name} onChangeText={set('business_name')} />
        <Field label="Page URL" value={p.page_url} onChangeText={set('page_url')} autoCapitalize="none" />
        <Field label="Address" value={p.address} onChangeText={set('address')} multiline />
        <Button title="Save profile" busy={busy === 'profile'} onPress={saveProfile} />
      </Card>
      <Card>
        <T weight="700">Contact verification</T>
        {([['phone', r.phone, r.phone_verified_at], ['email', r.email, r.email_verified_at]] as const).map(([type, value, done]) => (
          <Row key={type} between>
            <Row style={{ flex: 1 }}><Icon name={type === 'phone' ? 'call-outline' : 'mail-outline'} color={C.muted} /><T size={13} style={{ flex: 1 }} lines={1}>{value}</T></Row>
            {done ? <Badge text="Verified" tone="green" icon="checkmark-circle" /> : <Button small kind="outline" title="Send code" busy={busy === `ask-${type}`} onPress={() => askVerify(type)} />}
          </Row>
        ))}
      </Card>
      <Card>
        <T weight="700">Change email</T>
        <Field label={`New email (now ${r.email})`} value={email} onChangeText={(v) => { setEmail(v); setEmailSent(false); }} autoCapitalize="none" keyboardType="email-address" />
        {emailSent && <Field label="6-digit code from the new email" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />}
        <Button kind="outline" title={emailSent ? 'Verify new email' : 'Send code'} busy={busy === 'email'} disabled={!email.trim() || (emailSent && code.length !== 6)}
          onPress={() => run('email', async () => {
            if (!emailSent) { await call({ action: 'email_otp_request', new_email: email.trim() }); setCode(''); setEmailSent(true); toast('Code sent'); return; }
            await call({ action: 'email_otp_verify', code });
            updateMe({ email: email.trim() }); setEmail(''); setCode(''); setEmailSent(false); toast('Email updated — use it to sign in from now on');
          })} />
      </Card>
      <Card>
        <T weight="700">Change password</T>
        <Field label="Current password" value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} secureTextEntry />
        <Field label="New password (min 6)" value={pw.next} onChangeText={(v) => setPw({ ...pw, next: v })} secureTextEntry />
        <Field label="Confirm new password" value={pw.confirm} onChangeText={(v) => setPw({ ...pw, confirm: v })} secureTextEntry />
        <Button title="Update password" busy={busy === 'password'} disabled={!pw.current || !pw.next} onPress={changePassword} />
      </Card>
      <Sheet open={!!verify} onClose={() => setVerify('')} title={`Verify your ${verify}`}>
        <T color={C.muted}>We sent a 6-digit code to {verify === 'phone' ? r.phone : r.email}</T>
        <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
        <Button title="Verify" busy={busy === 'verify'} disabled={code.length !== 6} onPress={confirmVerify} />
      </Sheet>
    </Screen>
  );
}
