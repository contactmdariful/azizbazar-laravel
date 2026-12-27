import { useState } from 'react';
import { View } from 'react-native';
import { fn } from '@/lib/api';
import { cleanPhone, shortDate } from '@/lib/format';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Empty, Field, Line, Notice, Row, Screen, T } from '@/ui';

interface Result { success: boolean; message?: string; phone: string; rating: number | null; totalDeliveries: number; successfulDeliveries: number; failedDeliveries: number; courierData: Record<string, { success: number; cancel: number; total: number }>; checkedAt: string }

export default function Fraud() {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [r, setR] = useState<Result | null>(null);
  const check = async () => {
    setError(''); setR(null);
    if (!/^01[3-9]\d{8}$/.test(phone)) { setError('Enter a valid Bangladesh mobile number.'); return; }
    setBusy(true);
    try {
      const d = await fn<Result>('reseller-fraud-check', { phone });
      if (!d.success) throw new Error(d.message || 'Courier history could not be verified.');
      setR(d);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const good = (r?.rating ?? 0) >= 80;
  const tone = r?.rating == null ? C.muted : good ? C.green : r.rating >= 60 ? C.amber : C.red;

  return (
    <Screen title="Fraud checker" back>
      <Card>
        <Field label="Customer phone number" value={phone} onChangeText={(v) => { setPhone(cleanPhone(v)); setR(null); setError(''); }} keyboardType="phone-pad" placeholder="01XXXXXXXXX" returnKeyType="search" onSubmitEditing={check} />
        <Button icon="search" title="Check customer" busy={busy} disabled={!phone} onPress={check} />
      </Card>
      {!!error && <Notice tone="red" title={error} />}
      {r && !r.totalDeliveries && <Empty icon="help-circle-outline" title="No delivery history" text="No courier deliveries were found for this number." />}
      {r && r.totalDeliveries > 0 && (
        <>
          <Card style={{ alignItems: 'center' }}>
            <T size={13} color={C.muted}>{r.phone}</T>
            <T size={48} weight="800" color={tone}>{r.rating}%</T>
            <Badge text={r.rating == null ? 'No history' : good ? 'High delivery success' : r.rating >= 60 ? 'Moderate delivery success' : 'Low delivery success'} tone={good ? 'green' : (r.rating ?? 0) >= 60 ? 'amber' : 'red'} />
            <View style={{ alignSelf: 'stretch', gap: 6 }}>
              <Line label="Delivered + cancelled" value={String(r.totalDeliveries)} />
              <Line label="Delivered" value={String(r.successfulDeliveries)} color={C.green} />
              <Line label="Cancelled / failed" value={String(r.failedDeliveries)} color={C.red} />
            </View>
            <T size={11} color={C.faint}>Checked {shortDate(r.checkedAt, true)}</T>
          </Card>
          <Card>
            <T weight="700">By courier</T>
            {Object.entries(r.courierData).map(([name, c]) => (
              <View key={name} style={{ gap: 4 }}>
                <Row between><T weight="700" style={{ textTransform: 'capitalize' }}>{name}</T><T size={12} color={C.muted}>{c.success}/{c.total} delivered · {c.cancel} cancelled</T></Row>
                <View style={{ height: 8, borderRadius: R.pill, backgroundColor: C.line, overflow: 'hidden' }}><View style={{ height: 8, width: `${c.total ? (100 * c.success) / c.total : 0}%`, backgroundColor: C.green }} /></View>
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
