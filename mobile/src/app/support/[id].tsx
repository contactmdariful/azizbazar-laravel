import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { rpc } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { CATEGORY, STATUS, type TicketDetail } from '@/lib/tickets';
import { C, R } from '@/ui/theme';
import { Failed, Field, Icon, Loading, Row, Screen, T, useUi } from '@/ui';

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const { toast } = useUi();
  const q = useQuery({ queryKey: ['ticket', id], refetchInterval: 30_000, queryFn: () => rpc<TicketDetail>('reseller_ticket_get', { _id: id }) });
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const t = q.data;
  const send = async () => {
    if (busy || !reply.trim()) return;
    setBusy(true);
    try {
      qc.setQueryData(['ticket', id], await rpc<TicketDetail>('reseller_ticket_reply', { _id: id, _body: reply.trim() }));
      setReply('');
      void qc.invalidateQueries({ queryKey: ['tickets'] });
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  return (
    <Screen title={t ? `#T-${t.number}` : 'Ticket'} back onRefresh={q.refetch}
      footer={t ? <Row style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Field placeholder={t.status === 'resolved' ? 'Writing here reopens the ticket' : 'Write a reply'} value={reply} onChangeText={setReply} multiline /></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Send reply" disabled={busy || !reply.trim()} onPress={send} style={{ width: 50, height: 50, borderRadius: R.md, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', opacity: busy || !reply.trim() ? 0.5 : 1 }}><Icon name="send" color={C.white} /></Pressable>
      </Row> : undefined}>
      {!t ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : (
        <>
          <View><T size={17} weight="800">{t.subject}</T><T size={12} color={C.muted}>{CATEGORY[t.category] ?? t.category} · {STATUS[t.status]?.label ?? t.status}</T></View>
          {t.messages.map((m) => {
            const mine = m.author_type === 'reseller';
            return (
              <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', borderRadius: R.lg, padding: 12, backgroundColor: mine ? C.blueSoft : C.white }}>
                <T>{m.body}</T>
                <T size={11} color={C.muted}>{mine ? 'You' : 'Aziz Bazar Support'} · {shortDate(m.created_at, true)}</T>
              </View>
            );
          })}
        </>
      )}
    </Screen>
  );
}
