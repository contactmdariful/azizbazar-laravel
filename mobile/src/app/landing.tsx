import { useState } from 'react';
import { Linking, Share } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { fn, SITE } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { C } from '@/ui/theme';
import { Badge, Button, Card, Chip, Empty, Failed, Loading, Notice, Row, Screen, T, useUi } from '@/ui';

type Page = { id: string; title: string; slug: string; status: string; views?: number };
type List = { pages: Page[]; is_premium: boolean; landing_page_limit: number | null; count: number; error?: string };
const call = async <X,>(data: Record<string, unknown>) => { const d = await fn<any>('landing-pages', data); if (d?.error) throw new Error(d.error); return d as X; };

export default function Landing() {
  const { run, busy, toast } = useAction();
  const { confirm } = useUi();
  const [trash, setTrash] = useState(false);
  const q = useQuery({ queryKey: ['landing', trash], queryFn: () => call<List>({ action: 'list', ...(trash ? { trash: true } : {}) }) });
  const link = (p: Page) => `${SITE}/lp/${p.slug}`;
  // The visual editor needs a big screen, so designing happens on the website.
  const openEditor = (query: string) => Linking.openURL(`${SITE}/reseller?section=landing-pages${query}`);

  return (
    <Screen title="Landing pages" back onRefresh={q.refetch} footer={q.data?.is_premium && !trash ? <Button icon="open-outline" title="New page (opens website)" onPress={() => openEditor('&new=1')} /> : undefined}>
      {q.data && !q.data.is_premium && <Notice tone="violet" icon="lock-closed-outline" title="Landing pages need Premium" action="See plans" onPress={() => router.push('/plan')} />}
      <Row><Chip label="My pages" on={!trash} onPress={() => setTrash(false)} /><Chip label="Trash" on={trash} onPress={() => setTrash(true)} /></Row>
      <T size={12} color={C.muted}>Share and manage here. Design and publish in the website editor.</T>
      {!q.data ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : q.data.pages.length === 0 ? <Empty icon="document-outline" title={trash ? 'Trash is empty' : 'No landing pages yet'} /> : q.data.pages.map((p) => (
        <Card key={p.id}>
          <Row between><T weight="800" style={{ flex: 1 }} lines={1}>{p.title}</T>{!trash && <Badge text={p.status === 'published' ? 'Published' : p.status === 'scheduled' ? 'Scheduled' : 'Draft'} tone={p.status === 'published' ? 'green' : 'gray'} />}</Row>
          {!trash && <T size={12} color={C.muted}>/lp/{p.slug}{typeof p.views === 'number' ? ` · ${p.views} views` : ''}</T>}
          <Row style={{ flexWrap: 'wrap' }}>
            {trash ? (
              <>
                <Button small kind="outline" title="Restore" busy={busy === `r${p.id}`} onPress={() => run(`r${p.id}`, () => call({ action: 'restore', id: p.id }), 'Restored')} />
                <Button small kind="danger" title="Delete forever" onPress={async () => { if (await confirm({ title: 'Delete forever?', text: `"${p.title}" cannot be brought back.`, yes: 'Delete', danger: true })) await run('del', () => call({ action: 'delete', id: p.id }), 'Deleted'); }} />
              </>
            ) : (
              <>
                {p.status === 'published' && <Button small icon="share-social-outline" title="Share" onPress={() => Share.share({ message: link(p) })} />}
                {p.status === 'published' && <Button small kind="outline" title="Open" onPress={() => Linking.openURL(link(p))} />}
                <Button small kind="outline" title="Copy link" onPress={async () => { await Clipboard.setStringAsync(link(p)); toast('Link copied'); }} />
                <Button small kind="outline" title="Edit" onPress={() => openEditor(`&edit=${p.id}`)} />
                <Button small kind="plain" title="Duplicate" busy={busy === `d${p.id}`} onPress={() => run(`d${p.id}`, () => call({ action: 'duplicate', id: p.id }), 'Duplicated')} />
                <Button small kind="danger" title="Trash" onPress={async () => { if (await confirm({ title: 'Move to trash?', text: p.title, yes: 'Move', danger: true })) await run('trash', () => call({ action: 'trash', id: p.id }), 'Moved to trash'); }} />
              </>
            )}
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
