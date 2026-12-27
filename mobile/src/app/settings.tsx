import { useState } from 'react';
import { Pressable } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/auth/AuthProvider';
import { PinPad } from '@/auth/PinPad';
import { APP_VERSION } from '@/lib/api';
import { C } from '@/ui/theme';
import { Button, Card, Icon, IconTile, Line, Row, Screen, Sheet, T, useUi } from '@/ui';

type Step = '' | 'current' | 'next' | 'again' | 'finger';

export default function Settings() {
  const { biometric, setBiometric, unlock, changePin, lock, me } = useAuth();
  const { toast } = useUi();
  const finger = useQuery({ queryKey: ['has-fingerprint'], queryFn: async () => (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync()) });
  const [step, setStep] = useState<Step>('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setStep(''); setCurrent(''); setNext(''); setError(''); };

  const done = async (pin: string) => {
    setError('');
    if (step === 'current') { setCurrent(pin); setStep('next'); return; }
    if (step === 'next') { setNext(pin); setStep('again'); return; }
    setBusy(true);
    try {
      if (step === 'finger') {
        await unlock(pin); // checks the PIN with the server before keeping it behind the fingerprint
        if (await setBiometric(true, pin)) toast('Fingerprint unlock is on'); else toast('Fingerprint could not be turned on', true);
        close();
      } else if (pin !== next) {
        setError('দুইবার একই PIN দিন।'); setNext(''); setStep('next');
      } else {
        await changePin(current, pin);
        toast('PIN changed'); close();
      }
    } catch (e) {
      setError((e as Error).message);
      if (step === 'again') { setCurrent(''); setNext(''); setStep('current'); }
    } finally { setBusy(false); }
  };
  const titles: Record<Exclude<Step, ''>, string> = { current: 'Current PIN', next: 'New PIN', again: 'New PIN again', finger: 'Enter your PIN' };

  return (
    <Screen title="App settings" back>
      <Card onPress={() => setStep('current')}>
        <Row gap={12}><IconTile name="keypad-outline" tone="blue" /><T weight="700" style={{ flex: 1 }}>Change PIN</T><Icon name="chevron-forward" color={C.faint} /></Row>
      </Card>
      {finger.data && (
        <Card>
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: biometric }} onPress={async () => { if (biometric) { await setBiometric(false); toast('Fingerprint unlock is off'); } else setStep('finger'); }}>
            <Row gap={12}><IconTile name="finger-print-outline" tone="green" /><T weight="700" style={{ flex: 1 }}>Unlock with fingerprint</T><Icon name={biometric ? 'toggle' : 'toggle-outline'} size={40} color={biometric ? C.green : C.faint} /></Row>
          </Pressable>
        </Card>
      )}
      <Card>
        <Line label="Signed in as" value={me?.email ?? ''} />
        <Line label="App version" value={APP_VERSION} />
        <T size={12} color={C.muted}>অ্যাপ ৫ মিনিট বন্ধ থাকলে PIN চাইবে। PIN ভুলে গেলে লক স্ক্রিনে “Forgot PIN” দিয়ে পাসওয়ার্ডে লগইন করুন, অথবা ওয়েবের রিসেলার প্যানেল → Account থেকে রিসেট করুন।</T>
      </Card>
      <Button kind="outline" icon="lock-closed-outline" title="Lock now" onPress={lock} />
      <Sheet open={!!step} onClose={close} title="PIN">
        {!!step && <PinPad key={step} light title={titles[step]} error={error} busy={busy} onDone={done} />}
      </Sheet>
    </Screen>
  );
}
