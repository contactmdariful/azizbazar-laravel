import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useQuery } from '@tanstack/react-query';
import { db } from '@/lib/api';
import { useReseller } from '@/lib/data';
import { useAction } from '@/lib/useAction';
import { parseDay, shortDate, tk } from '@/lib/format';
import { fromDay, type OrderFilter } from '@/lib/orders';
import { reportTotals, realProfit, type ReportRow } from '@/lib/report';
import { C } from '@/ui/theme';
import { Badge, Button, Card, Chip, Chips, Empty, Failed, Loading, Row, Screen, T } from '@/ui';
import { ORDER_STATUS } from '@/ui/parts';

const RANGES: [OrderFilter['range'], string][] = [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['all', 'All time']];
const COLUMNS = 'id, order_number, status, created_at, customer_name, reseller_sale_amount, reseller_profit, reseller_customer_paid, reseller_advance_prepaid, courier_source';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export default function Reports() {
  const me = useReseller();
  const { run, busy } = useAction();
  const [range, setRange] = useState<OrderFilter['range']>('30d');
  const q = useQuery({ queryKey: ['report-orders'], enabled: !!me.data, queryFn: () => db<ReportRow[]>({ table: 'orders', select: COLUMNS, eq: { reseller_id: me.data!.id }, order: ['created_at', false], limit: 1000 }) });
  const rows = useMemo(() => { const from = fromDay(range); const start = from ? new Date(`${from}T00:00:00+06:00`) : null; return (q.data ?? []).filter((o) => !start || parseDay(o.created_at) >= start); }, [q.data, range]);
  const t = reportTotals(rows);

  const pdf = () => run('pdf', async () => {
    const html = `<html><head><meta charset="utf-8"><style>body{font-family:sans-serif;padding:24px}table{width:100%;border-collapse:collapse;font-size:11px}td,th{border:1px solid #ddd;padding:5px;text-align:left}th{background:#0A55E0;color:#fff}</style></head><body>
      <h2>${esc(me.data?.business_name || 'Reseller report')}</h2><p>Sales report · ${shortDate(new Date().toISOString())}</p>
      <p>Orders: ${rows.length} · Delivered: ${t.delivered} · Returned/Cancelled: ${t.failed}<br>Sales: ${tk(t.sales)} · Delivered profit: ${tk(t.profit)}</p>
      <table><tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th>Sale</th><th>Profit</th></tr>
      ${rows.map((o) => `<tr><td>${esc(o.order_number)}</td><td>${shortDate(o.created_at)}</td><td>${esc(o.customer_name)}</td><td>${esc(ORDER_STATUS[o.status]?.label ?? o.status)}</td><td>${tk(o.reseller_sale_amount)}</td><td>${tk(realProfit(o))}</td></tr>`).join('')}
      </table></body></html>`;
    if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
    const { uri } = await Print.printToFileAsync({ html });
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf' });
  });

  return (
    <Screen title="Reports" back onRefresh={q.refetch} footer={<Button icon="download-outline" title="Download PDF" busy={busy === 'pdf'} disabled={!rows.length} onPress={pdf} />}>
      <Chips>{RANGES.map(([k, l]) => <Chip key={k} label={l} on={range === k} onPress={() => setRange(k)} />)}</Chips>
      {!q.data ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {[['Sales', tk(t.sales), C.ink], ['Delivered profit', tk(t.profit), C.green], ['Delivered', String(t.delivered), C.ink], ['Returned / cancelled', String(t.failed), C.red]].map(([l, v, c]) => (
              <Card key={l} style={{ flexGrow: 1, flexBasis: '45%' }}><T size={12} color={C.muted}>{l}</T><T size={22} weight="800" color={c}>{v}</T></Card>
            ))}
          </View>
          {rows.length === 0 ? <Empty title="No orders in this period" /> : (
            <Card style={{ gap: 0, paddingVertical: 4 }}>
              {rows.slice(0, 100).map((o, i) => (
                <Row key={o.id} between style={{ borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingVertical: 10 }}>
                  <View style={{ flex: 1 }}><T weight="700" size={13} lines={1}>{o.customer_name}</T><T size={11} color={C.muted}>{o.order_number} · {shortDate(o.created_at)}</T></View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}><T weight="800">{tk(o.reseller_sale_amount)}</T><Badge text={ORDER_STATUS[o.status]?.label ?? o.status} tone={ORDER_STATUS[o.status]?.tone ?? 'gray'} /></View>
                </Row>
              ))}
              {rows.length > 100 && <T size={12} color={C.muted} center>The PDF has all {rows.length} orders.</T>}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
