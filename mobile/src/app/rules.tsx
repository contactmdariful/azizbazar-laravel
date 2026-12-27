import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { rpc } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { shortDate } from '@/lib/format';
import { ruleSections, type Rules } from '@/lib/rules';
import { C } from '@/ui/theme';
import { Button, Card, Failed, Loading, Notice, Row, Screen, T } from '@/ui';

export default function RulesScreen() {
  const { run, busy } = useAction();
  const q = useQuery({ queryKey: ['rules'], queryFn: () => rpc<Rules>('reseller_rules') });
  const r = q.data;
  if (!r) return <Screen title="Rules & policies" back onRefresh={q.refetch}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />}</Screen>;
  const accepted = (r.accepted_version ?? 0) >= r.version;
  return (
    <Screen title="Rules & policies" back onRefresh={q.refetch}
      footer={accepted ? undefined : <Button icon="checkmark-circle-outline" title={`I have read and accept (version ${r.version})`} busy={busy === 'accept'} onPress={() => run('accept', () => rpc('reseller_rules_accept', { _version: r.version }), 'Thank you — rules accepted')} />}>
      <T size={12} color={C.muted}>Version {r.version}{r.updated_at ? ` · updated ${shortDate(r.updated_at)}` : ''}</T>
      {!accepted && !!r.accepted_version && !!r.change_note && <Notice tone="orange" title={`What changed in version ${r.version}`} text={r.change_note} />}
      {accepted && <Notice tone="green" icon="checkmark-circle-outline" title={`You accepted version ${r.version}${r.accepted_at ? ` on ${shortDate(r.accepted_at)}` : ''}`} />}
      {ruleSections(r).map((s, i) => (
        <Card key={s.title}>
          <T weight="800" size={15}>{i + 1}. {s.title}</T>
          {s.items.map((it) => <Row key={it} style={{ alignItems: 'flex-start' }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.blue, marginTop: 8 }} /><T size={13} style={{ flex: 1, lineHeight: 21 }}>{it}</T></Row>)}
        </Card>
      ))}
    </Screen>
  );
}
