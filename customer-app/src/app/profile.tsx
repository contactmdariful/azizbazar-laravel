import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fn } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, Card, Empty, Field, Loading, Screen, T, useUi } from '@/ui';

export default function Profile() {
  const session = useSession();
  const cache = useQueryClient();
  const { toast } = useUi();
  const profile = useQuery({ queryKey: ['profile', session?.phone], enabled: !!session, queryFn: async () => (await fn<any>('customer-auth', { action: 'get-profile' })).profile });
  const [form, setForm] = useState({ name: '', email: '', address: '', area: '', city: '' });
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    const p = profile.data;
    if (p) setForm({ name: p.name ?? '', email: p.email ?? '', address: p.address ?? '', area: p.area ?? '', city: p.city ?? '' });
  }, [profile.data]);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const run = async (what: string, work: () => Promise<unknown>, ok: string) => {
    setBusy(what);
    try { await work(); toast(ok); } catch (e) { toast((e as Error).message, true); } finally { setBusy(''); }
  };

  if (!session) return <Screen title="আমার তথ্য" back><Empty title="আগে লগইন করুন" action={<Button small title="লগইন" onPress={() => router.replace('/login')} />} /></Screen>;
  return (
    <Screen title="আমার তথ্য" back>
      {profile.isLoading ? <Loading /> : (
        <Card>
          <Field label="নাম" value={form.name} onChangeText={set('name')} />
          <Field label="ইমেইল" value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
          <Field label="ঠিকানা" value={form.address} onChangeText={set('address')} multiline />
          <Field label="এলাকা / থানা" value={form.area} onChangeText={set('area')} />
          <Field label="জেলা / শহর" value={form.city} onChangeText={set('city')} />
          {!profile.data && <T size={12}>প্রথম অর্ডারের পর আপনার তথ্য এখানে সেভ হবে।</T>}
          <Button title="সেভ করুন" busy={busy === 'save'} disabled={!profile.data} onPress={() => void run('save', async () => { await fn('customer-auth', { action: 'update-profile', ...form }); await cache.invalidateQueries({ queryKey: ['profile'] }); }, 'সেভ হয়েছে')} />
        </Card>
      )}
      <Card>
        <T size={16} weight="800">পাসওয়ার্ড বদলান</T>
        <Field label="বর্তমান পাসওয়ার্ড" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
        <Field label="নতুন পাসওয়ার্ড" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" />
        <Button kind="outline" title="বদলান" busy={busy === 'pass'} onPress={() => void run('pass', async () => { await fn('customer-auth', { action: 'change-password', current_password: current, new_password: next }); setCurrent(''); setNext(''); }, 'পাসওয়ার্ড বদলেছে')} />
      </Card>
    </Screen>
  );
}
