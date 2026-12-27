import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { rpc } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { shortDate } from '@/lib/format';
import { CATEGORY, STATUS, type Ticket } from '@/lib/tickets';
import { C } from '@/ui/theme';
import { Badge, Button, Card, Chip, Empty, Failed, Field, Loading, Row, Screen, Sheet, T } from '@/ui';

const blank = { subject: '', category: 'payment', order: '', body: '' };

export default function Support() {
  const { run, busy, toast } = useAction();
  const q = useQuery({ queryKey: ['tickets'], refetchInterval: 60_000, queryFn: () => rpc<Ticket[]>('reseller_tickets_mine') });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const set = (k: keyof typeof blank) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const send = () => run('send', async () => {
    const r = await rpc<{ id: string; number: number }>('reseller_ticket_create', { _subject: f.subject.trim(), _category: f.category, _order_number: f.order.trim(), _body: f.body.trim() });
    setOpen(false); setF(blank);
    toast(`Ticket #T-${r.number} opened`);
    router.push(`/support/${r.id}`);
  });
  return (
    <Screen title="Support" back onRefresh={q.refetch} footer={<Button icon="add" title="Report a problem" onPress={() => setOpen(true)} />}>
      {!q.data ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : q.data.length === 0
        ? <Empty icon="help-buoy-outline" title="No tickets yet" text="Tell us about any payment, order, courier or account problem." />
        : q.data.map((x) => (
          <Card key={x.id} onPress={() => router.push(`/support/${x.id}`)}>
            <Row between style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}><T weight="700">{x.subject}</T><T size={11} color={C.muted}>#T-{x.number} · {CATEGORY[x.category] ?? x.category} · {shortDate(x.last_message_at, true)}</T></View>
              <Badge text={STATUS[x.status]?.label ?? x.status} tone={STATUS[x.status]?.tone ?? 'gray'} />
            </Row>
          </Card>
        ))}
      <Sheet open={open} onClose={() => setOpen(false)} title="Report a problem">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{Object.entries(CATEGORY).map(([k, l]) => <Chip key={k} label={l} on={f.category === k} onPress={() => set('category')(k)} />)}</View>
        <Field label="Problem in one line" value={f.subject} onChangeText={set('subject')} maxLength={200} placeholder="e.g. Withdrawal money not received" />
        <Field label="Order number (if any)" value={f.order} onChangeText={set('order')} autoCapitalize="characters" />
        <Field label="Details" value={f.body} onChangeText={set('body')} maxLength={4000} multiline />
        <Button title="Send" busy={busy === 'send'} disabled={!f.subject.trim() || !f.body.trim()} onPress={send} />
      </Sheet>
    </Screen>
  );
}
