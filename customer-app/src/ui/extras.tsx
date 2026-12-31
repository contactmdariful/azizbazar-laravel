/** Product extras filled in by the admin, the same ones the website shows. Each part hides when empty. */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useCart } from '@/lib/cart';
import { taka } from '@/lib/format';
import { tiersOf } from '@/lib/rules';
import { colorsOf, stockOf, type Product, type ProductFull, type Settings } from '@/lib/shop';
import { Button, Card, Icon, Row, T, type IconName } from '@/ui';
import { Photo } from './shop';
import { C, R } from './theme';

export function Highlights({ product }: { product: ProductFull }) {
  const list = (product.highlights ?? []).filter(Boolean);
  if (!product.short_description && !list.length && !product.warranty_text) return null;
  return (
    <Card>
      {!!product.short_description && <T size={14} color={C.muted} style={{ lineHeight: 22 }}>{product.short_description}</T>}
      {list.map((h, i) => <Row key={i} gap={8} style={{ alignItems: 'flex-start' }}><Icon name="checkmark" size={18} color={C.green} /><T size={14} style={{ flex: 1 }}>{h}</T></Row>)}
      {!!product.warranty_text && <Row gap={8}><Icon name="shield-checkmark-outline" size={18} color={C.green} /><T size={13} weight="700" color={C.green} style={{ flex: 1 }}>{product.warranty_text}</T></Row>}
    </Card>
  );
}

export function OfferTimer({ endsAt }: { endsAt?: string | null }) {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  const [now, setNow] = useState(() => Date.now());
  const live = end > now;
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  if (!live) return null;
  const left = Math.floor((end - now) / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const days = Math.floor(left / 86400);
  return (
    <Card style={{ borderColor: C.red }}>
      <Row between>
        <T weight="700" color={C.red}>অফার শেষ হবে</T>
        <T size={17} weight="800" color={C.red}>{`${days ? `${days} দিন ` : ''}${two(Math.floor((left % 86400) / 3600))}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`}</T>
      </Row>
    </Card>
  );
}

/** Delivery and return promises from Settings; nothing is shown until the owner saves them. */
export function PurchaseInfo({ info }: { info?: Settings['purchase_info'] }) {
  if (!info) return null;
  const dhaka = info.delivery_days_dhaka?.trim();
  const outside = info.delivery_days_outside?.trim();
  const rows: [IconName, string][] = [];
  if (info.cash_on_delivery) rows.push(['cash-outline', 'ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দেবেন']);
  if (info.check_before_pay) rows.push(['cube-outline', 'ডেলিভারিম্যানের সামনে পণ্য দেখে তারপর টাকা দেবেন']);
  if (dhaka || outside) rows.push(['bicycle-outline', `ডেলিভারি সময়: ${[dhaka && `ঢাকায় ${dhaka}`, outside && `ঢাকার বাইরে ${outside}`].filter(Boolean).join(', ')}`]);
  if (info.return_policy?.trim()) rows.push(['refresh-outline', info.return_policy.trim()]);
  if (!rows.length) return null;
  return (
    <Card>
      {rows.map(([icon, text]) => <Row key={icon} gap={10} style={{ alignItems: 'flex-start' }}><Icon name={icon} size={18} color={C.blue} /><T size={13} style={{ flex: 1 }}>{text}</T></Row>)}
    </Card>
  );
}

export function Faq({ product }: { product: ProductFull }) {
  const [open, setOpen] = useState<number>();
  const list = (product.faqs ?? []).filter((f) => f?.q && f?.a);
  if (product.warranty_terms) list.push({ q: 'ওয়ারেন্টির শর্ত', a: product.warranty_terms });
  if (!list.length) return null;
  return (
    <Card>
      <T size={16} weight="800">সাধারণ প্রশ্ন</T>
      {list.map((f, i) => (
        <Pressable key={i} accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => setOpen(open === i ? undefined : i)} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10, gap: 6 }}>
          <Row between><T size={14} weight="700" style={{ flex: 1 }}>{f.q}</T><Icon name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} /></Row>
          {open === i && <T size={13} color={C.muted} style={{ lineHeight: 20 }}>{f.a}</T>}
        </Pressable>
      ))}
    </Card>
  );
}

/** "এর সাথে নিতে পারেন": the admin's suggestions, added with one tap; a product with colours opens its page. */
export function CrossSell({ ids, all }: { ids?: string[] | null; all: Product[] }) {
  const cart = useCart();
  const list = (ids ?? []).slice(0, 6).map((id) => all.find((p) => p.id === id)).filter((p): p is Product => !!p && stockOf(p) !== 0);
  if (!list.length) return null;
  return (
    <Card>
      <T size={16} weight="800">এর সাথে নিতে পারেন</T>
      <T size={12} color={C.muted}>একই ডেলিভারিতে আসবে।</T>
      {list.map((p) => {
        const added = cart.lines.some((l) => l.productId === p.id);
        const open = () => router.push(`/product/${p.slug}`);
        return (
          <Row key={p.id} gap={10}>
            <Pressable accessibilityLabel={p.name_en} onPress={open}><Photo uri={p.images[0]} style={{ width: 60, height: 60, borderRadius: R.sm }} /></Pressable>
            <View style={{ flex: 1, gap: 2 }}><T size={13} weight="600" lines={2}>{p.name_en}</T><T weight="800" color={C.orange}>{taka(p.price)}</T></View>
            {colorsOf(p).length > 0
              ? <Button small kind="outline" title="দেখুন" onPress={open} />
              : <Button small kind="outline" title={added ? 'যোগ হয়েছে' : 'যোগ করুন'} disabled={added} onPress={() => cart.add({ productId: p.id, slug: p.slug, name: p.name_en, base: p.price, price: p.price, qty: 1, image: p.images[0], tiers: tiersOf(p.quantity_tiers) })} />}
          </Row>
        );
      })}
    </Card>
  );
}
