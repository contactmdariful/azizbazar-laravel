import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { APP_VERSION, SITE, logout } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useContact } from '@/lib/shop';
import { Button, Card, Icon, IconTile, Row, Screen, T, useUi, type IconName } from '@/ui';
import { contactLinks } from '@/ui/contact';
import { C } from '@/ui/theme';

function Item({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} android_ripple={{ color: '#0A55E014' }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 }}>
      <IconTile name={icon} size={34} />
      <T weight="600" style={{ flex: 1 }}>{label}</T>
      <Icon name="chevron-forward" size={18} color={C.faint} />
    </Pressable>
  );
}

export default function Account() {
  const session = useSession();
  const contact = useContact().data;
  const links = contactLinks(contact);
  const cache = useQueryClient();
  const { confirm } = useUi();
  const page = (slug: string) => () => void Linking.openURL(`${SITE}/page/${slug}`);
  const out = async () => {
    if (!(await confirm({ title: 'লগআউট করবেন?', yes: 'লগআউট' }))) return;
    await logout();
    cache.removeQueries({ queryKey: ['my-orders'] });
    cache.removeQueries({ queryKey: ['profile'] });
  };
  return (
    <Screen title="অ্যাকাউন্ট">
      <Card style={{ backgroundColor: C.blue, borderColor: C.blue }}>
        <Row gap={14}>
          <IconTile name="person" size={52} />
          <View style={{ flex: 1 }}>
            <T size={17} weight="800" color={C.white}>{session ? session.phone : 'স্বাগতম'}</T>
            <T size={12} color="#CFE0FF">{session ? 'লগইন আছেন' : 'লগইন করে আপনার অর্ডার দেখুন'}</T>
          </View>
        </Row>
        {!session && <Button title="লগইন / রেজিস্টার" onPress={() => router.push('/login')} />}
      </Card>
      {session && (
        <Card>
          <Item icon="create-outline" label="আমার তথ্য ও ঠিকানা" onPress={() => router.push('/profile')} />
          <Item icon="receipt-outline" label="আমার অর্ডার" onPress={() => router.push('/orders')} />
        </Card>
      )}
      <Card>
        <T size={16} weight="800">যোগাযোগ</T>
        {links.call && <Item icon="call-outline" label={contact!.contact_phone!} onPress={links.call} />}
        {links.whatsapp && <Item icon="logo-whatsapp" label="WhatsApp-এ কথা বলুন" onPress={() => links.whatsapp!()} />}
        {links.email && <Item icon="mail-outline" label={contact!.contact_email!} onPress={links.email} />}
        {!!contact?.contact_address && <T size={13} color={C.muted}>{contact.contact_address}</T>}
      </Card>
      <Card>
        <Item icon="information-circle-outline" label="আমাদের সম্পর্কে" onPress={page('about-us')} />
        <Item icon="bicycle-outline" label="ডেলিভারি নীতি" onPress={page('shipping-policy')} />
        <Item icon="refresh-outline" label="রিটার্ন নীতি" onPress={page('return-policy')} />
        <Item icon="shield-checkmark-outline" label="প্রাইভেসি পলিসি" onPress={page('privacy-policy')} />
        <Item icon="document-text-outline" label="শর্তাবলি" onPress={page('terms-conditions')} />
      </Card>
      {session && <Button kind="danger" title="লগআউট" icon="log-out-outline" onPress={out} />}
      <T size={12} color={C.faint} center>{`Aziz Bazar ${APP_VERSION}`}</T>
    </Screen>
  );
}
