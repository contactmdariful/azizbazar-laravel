import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { rpc, SITE } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { cleanNumber, shortDate } from '@/lib/format';
import { shareCsv } from '@/lib/share';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Failed, Field, Icon, Loading, Notice, Row, Screen, T, useUi } from '@/ui';

type Delivery = { id: string; event: string; status: 'pending' | 'sent' | 'failed'; response_code: number | null; created_at: string; subject: string | null; site: string | null };
type Key = { id: string; label: string; prefix: string; last_used_at: string | null; today: { requests: number; errors: number } };
type Hook = { id: string; url: string; active: boolean; secret?: string; consecutive_failures: number };
type Overview = { premium: boolean; base_url: string; product_count: number; keys: Key[]; webhooks: Hook[]; deliveries: Delivery[] };
const PRICING: [string, string][] = [['suggested', 'Suggested price'], ['retail', 'Shop price'], ['markup_percent', 'My cost + %'], ['markup_fixed', 'My cost + ৳']];

export default function ApiAccess() {
  const { run, busy, toast } = useAction();
  const { confirm } = useUi();
  const q = useQuery({ queryKey: ['api-overview'], refetchInterval: 60_000, queryFn: () => rpc<Overview>('reseller_api_overview') });
  const [name, setName] = useState('');
  const [newKey, setNewKey] = useState('');
  const [fmt, setFmt] = useState<'woocommerce' | 'shopify'>('woocommerce');
  const [pricing, setPricing] = useState('suggested');
  const [markup, setMarkup] = useState('30');
  const [url, setUrl] = useState('');
  const o = q.data;
  if (!o) return <Screen title="API & integrations" back onRefresh={q.refetch}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />}</Screen>;
  const locked = !o.premium;
  const copy = async (text: string) => { await Clipboard.setStringAsync(text); toast('Copied'); };
  const Copyable = ({ label, value }: { label: string; value: string }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`Copy ${label}`} onPress={() => copy(value)} style={{ backgroundColor: C.bg, borderRadius: R.md, padding: 10 }}>
      <T size={11} color={C.muted}>{label}</T>
      <Row between><T size={12} weight="600" style={{ flex: 1 }}>{value}</T><Icon name="copy-outline" size={18} color={C.blue} /></Row>
    </Pressable>
  );

  return (
    <Screen title="API & integrations" back onRefresh={q.refetch}>
      {locked && <Notice tone="violet" icon="lock-closed-outline" title="Premium plan needed" text="The API, the WordPress plugin and the import files are part of Premium." action="See plans" onPress={() => router.push('/plan')} />}
      <Card>
        <T weight="700">Connect your website</T>
        <T size={13} color={C.muted}>WordPress: download the plugin on your computer, upload it in Plugins → Add New, then paste an API key from below.</T>
        <Row>
          <Button small kind="outline" icon="download-outline" title="Plugin" disabled={locked} onPress={() => Linking.openURL(`${SITE}/downloads/azizbazar-reseller-sync.zip`)} style={{ flex: 1 }} />
          <Button small kind="outline" icon="book-outline" title="API docs" onPress={() => Linking.openURL(`${SITE}/developers`)} style={{ flex: 1 }} />
        </Row>
      </Card>

      <Card>
        <T weight="700">API keys</T>
        <Copyable label="Base URL" value={o.base_url} />
        {!!newKey && <View style={{ gap: 6 }}><Notice tone="amber" title="Copy your new key now — it is shown only once." /><Copyable label="API key" value={newKey} /></View>}
        {o.keys.map((k) => (
          <Row key={k.id} between style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
            <View style={{ flex: 1 }}><T weight="700">{k.label} <T size={11} color={C.muted}>{k.prefix}…</T></T><T size={11} color={C.muted}>{k.last_used_at ? `Last used ${shortDate(k.last_used_at, true)}` : 'Not used yet'} · today {k.today.requests} calls{k.today.errors ? `, ${k.today.errors} errors` : ''}</T></View>
            <Button small kind="danger" title="Revoke" onPress={async () => { if (await confirm({ title: `Revoke "${k.label}"?`, text: 'Websites using this key stop working now.', yes: 'Revoke', danger: true })) await run('revoke', () => rpc('reseller_api_key_revoke', { _id: k.id }), 'Key revoked'); }} />
          </Row>
        ))}
        {!locked && o.keys.length < 5 && (
          <>
            <Field label="New key name" value={name} onChangeText={setName} maxLength={60} placeholder='e.g. "WordPress shop"' />
            <Button icon="key-outline" title="Create key" busy={busy === 'key'} disabled={!name.trim()} onPress={() => run('key', async () => { setNewKey((await rpc<{ api_key: string }>('reseller_api_key_create', { _label: name.trim() })).api_key); setName(''); })} />
          </>
        )}
      </Card>

      <Card>
        <T weight="700">Import file (no coding)</T>
        <T size={13} color={C.muted}>All {o.product_count} reseller products with photos, variants and stock.</T>
        <Row><Chip label="WooCommerce" on={fmt === 'woocommerce'} onPress={() => setFmt('woocommerce')} /><Chip label="Shopify" on={fmt === 'shopify'} onPress={() => setFmt('shopify')} /></Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{PRICING.map(([k, l]) => <Chip key={k} label={l} on={pricing === k} onPress={() => setPricing(k)} />)}</View>
        {pricing.startsWith('markup') && <Field label={pricing === 'markup_percent' ? 'Markup (%)' : 'Markup (৳)'} value={markup} onChangeText={(v) => setMarkup(cleanNumber(v))} keyboardType="numeric" />}
        <Button kind="blue" icon="download-outline" title="Get the file" disabled={locked} busy={busy === 'csv'} onPress={() => run('csv', async () => { const d = await rpc<{ filename: string; csv: string }>('reseller_export_csv', { _format: fmt, _pricing: pricing, _value: Number(markup) || 0 }); await shareCsv(d.filename, d.csv.replace(/^\ufeff/, '')); })} />
      </Card>

      <Card>
        <T weight="700">Webhooks (instant updates)</T>
        {o.webhooks.map((h) => (
          <View key={h.id} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10, gap: 8 }}>
            <Row between><T size={13} weight="600" style={{ flex: 1 }}>{h.url}</T><Badge text={h.active ? 'On' : 'Off'} tone={h.active ? 'green' : 'gray'} /></Row>
            {!!h.secret && <Copyable label="Signing secret" value={h.secret} />}
            {h.consecutive_failures >= 3 && <Notice tone="red" title={`Not accepted the last ${h.consecutive_failures} calls`} />}
            <Row style={{ flexWrap: 'wrap' }}>
              <Button small kind="outline" title={h.active ? 'Turn off' : 'Turn on'} onPress={() => run('hook', () => rpc('reseller_webhook_save', { _id: h.id, _url: h.url, _active: !h.active, _rotate: false }), 'Saved')} />
              <Button small kind="outline" title="Test" onPress={() => run('test', async () => { const d = await rpc<{ ok: boolean; message: string }>('reseller_webhook_test', { _id: h.id }); toast(d.message, !d.ok); })} />
              <Button small kind="outline" title="New secret" onPress={async () => { if (await confirm({ title: 'Create a new signing secret?', text: 'Update it on that website too.', yes: 'Create' })) await run('rotate', () => rpc('reseller_webhook_save', { _id: h.id, _url: h.url, _active: h.active, _rotate: true }), 'Saved'); }} />
              <Button small kind="danger" title="Remove" onPress={async () => { if (await confirm({ title: 'Remove this webhook?', yes: 'Remove', danger: true })) await run('del', () => rpc('reseller_webhook_delete', { _id: h.id }), 'Removed'); }} />
            </Row>
          </View>
        ))}
        {!locked && o.webhooks.length < 5 && (
          <>
            <Field label="New webhook URL" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="https://yourshop.com/azizbazar-webhook" />
            <Button title="Add webhook" busy={busy === 'add'} disabled={!url.trim()} onPress={async () => { if (await run('add', () => rpc('reseller_webhook_save', { _id: undefined, _url: url.trim(), _active: true, _rotate: false }), 'Webhook saved')) setUrl(''); }} />
          </>
        )}
        {o.deliveries.slice(0, 15).map((d) => (
          <Row key={d.id} between style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
            <View style={{ flex: 1 }}><T size={12} weight="600">{d.event} {d.subject ?? ''}</T><T size={11} color={C.muted}>{shortDate(d.created_at, true)} · {d.site ?? '—'}{d.response_code ? ` · HTTP ${d.response_code}` : ''}</T></View>
            {d.status === 'failed' && d.event !== 'ping' ? <Button small kind="plain" title="Send again" onPress={() => run('retry', () => rpc('reseller_webhook_retry', { _delivery_id: d.id }), 'Will be sent again')} /> : <Badge text={d.status} tone={d.status === 'sent' ? 'green' : d.status === 'failed' ? 'red' : 'amber'} />}
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
