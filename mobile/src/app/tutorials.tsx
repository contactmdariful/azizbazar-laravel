import { Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useQuery } from '@tanstack/react-query';
import { db } from '@/lib/api';
import { C, R } from '@/ui/theme';
import { Empty, Failed, Icon, Loading, Screen, T } from '@/ui';

type Lesson = { id: string; title: string; youtube_video_id: string };

export default function Tutorials() {
  const q = useQuery({ queryKey: ['tutorials'], queryFn: () => db<Lesson[]>({ table: 'reseller_tutorials', select: 'id, title, youtube_video_id', eq: { is_published: true }, order: ['sort_order'] }) });
  const watch = (id: string) => { const url = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`; return Linking.openURL(url).catch(() => WebBrowser.openBrowserAsync(url)); };
  return (
    <Screen title="Tutorials" back onRefresh={q.refetch}>
      {!q.data ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : q.data.length === 0 ? <Empty icon="play-circle-outline" title="No tutorials published yet" /> : q.data.map((l, i) => (
        <Pressable key={l.id} accessibilityRole="button" onPress={() => watch(l.youtube_video_id)} style={{ backgroundColor: C.white, borderRadius: R.lg, overflow: 'hidden' }}>
          <View style={{ aspectRatio: 16 / 9, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={{ uri: `https://i.ytimg.com/vi/${l.youtube_video_id}/hqdefault.jpg` }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#000000A0', alignItems: 'center', justifyContent: 'center' }}><Icon name="play" color={C.white} size={28} /></View>
          </View>
          <View style={{ padding: 12 }}><T size={11} weight="800" color={C.muted}>LESSON {i + 1}</T><T weight="700">{l.title}</T></View>
        </Pressable>
      ))}
    </Screen>
  );
}
