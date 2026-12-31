import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { db, fn } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { taka } from '@/lib/format';
import { remember } from '@/lib/myOrders';
import { PAY_CANCEL, PAY_RETURN, deviceId, loadDraft, paymentUrl, placeOrder, saveDraft, type Placed } from '@/lib/order';
import { PHONE, advanceDue, allFreeDelivery, deliveryCost, fullPhone, type Zone } from '@/lib/rules';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/shop';
import { Button, Card, Empty, Field, Icon, Line, Notice, Row, Screen, T, useUi } from '@/ui';
import { usePay } from '@/ui/PayScreen';
import { C, R } from '@/ui/theme';

const ZONES: [Zone, string][] = [['inside_dhaka', 'ঢাকার ভিতরে'], ['outside_dhaka', 'ঢাকার বাইরে']];

export default function Checkout() {
  const cart = useCart();
  const session = useSession();
  const settings = useSettings().data;
  const cache = useQueryClient();
  const pay = usePay();
  const { toast } = useUi();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [zone, setZone] = useState<Zone | null>(null);
  const [tried, setTried] = useState(false);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState<{ coupon_id: string; code: string; discount: number; for: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);
  const sentFor = useRef('');

  // Last used details, else the signed-in customer's profile.
  useEffect(() => {
    void (async () => {
      const d = await loadDraft();
      if (d) { setName(d.name); setPhone(d.phone); setAddress(d.address); setZone(d.zone); }
      else if (session) {
        try {
          const p = (await fn<any>('customer-auth', { action: 'get-profile' })).profile;
          setName((v) => v || p?.name || ''); setPhone((v) => v || session.phone);
          setAddress((v) => v || [p?.address, p?.area, p?.city].filter(Boolean).join(', '));
        } catch { setPhone((v) => v || session.phone); }
      }
      loaded.current = true;
    })();
  }, []);

  // Delivery flags are always read fresh, never from what the cart remembered.
  const ids = [...new Set(cart.lines.map((l) => l.productId))].sort();
  const delivery = useQuery({
    queryKey: ['delivery', ids], enabled: ids.length > 0, staleTime: 0,
    queryFn: async () => {
      const rows = await db<{ id: string; free_delivery: boolean }[]>({ table: 'products', select: 'id, free_delivery', eq: { is_active: true }, in: { id: ids } });
      if ((rows ?? []).length !== ids.length) throw new Error('কার্টের কোনো পণ্য আর পাওয়া যাচ্ছে না। কার্ট থেকে সেটি সরিয়ে দিন।');
      return rows;
    },
  });
  const goodPhone = PHONE.test(phone.trim());
  const rating = useQuery({
    queryKey: ['rating', phone.trim()], enabled: goodPhone, retry: false, gcTime: 0,
    queryFn: () => fn<{ rating: number; totalDeliveries: number }>('check-courier-history', { phone: phone.trim() })
      .catch(() => ({ rating: 50, totalDeliveries: 0 })),
  });

  const free = allFreeDelivery(ids, delivery.data ?? []);
  const shipping = deliveryCost(zone, settings?.shipping_rates, free);
  const discount = coupon && coupon.for === cart.subtotal ? coupon.discount : 0;
  const total = cart.subtotal + shipping - discount;
  const advance = advanceDue(settings?.advance_payment_config, !!settings?.payment_gateway?.is_enabled, goodPhone ? rating.data ?? null : null, shipping, total);

  const apply = async (typed: string) => {
    if (!typed.trim()) return;
    setChecking(true);
    try {
      const r = await fn<any>('coupons', { action: 'validate', code: typed.trim().toUpperCase(), subtotal: cart.subtotal });
      if (!r?.coupon_id) throw new Error(r?.error || 'কুপন যাচাই করা যায়নি');
      setCoupon({ ...r, for: cart.subtotal });
    } catch (e) { setCoupon(null); toast((e as Error).message, true); } finally { setChecking(false); }
  };
  // The cart changed: work the discount out again.
  useEffect(() => { if (coupon && coupon.for !== cart.subtotal && cart.subtotal > 0) void apply(coupon.code); }, [cart.subtotal]);

  const valid = { name: name.trim().length >= 2, phone: goodPhone, address: address.trim().length >= 10 };
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      void saveDraft({ name, phone, address, zone });
      // Same as the website: an unfinished order is kept so the shop can follow it up.
      if (valid.name && valid.phone && valid.address && cart.lines.length && sentFor.current !== phone) {
        sentFor.current = phone;
        void deviceId().then((device_id) => fn('abandoned-checkout', { action: 'save', phone, name, address, device_id, shipping_zone: zone, cart_data: cart.lines.map((l) => ({ productId: l.productId, productName: l.name, price: l.price, color: l.color || null, quantity: l.qty })) })).catch(() => {});
      }
    }, 800);
    return () => clearTimeout(t);
  }, [name, phone, address, zone]);

  const done = (o: Placed, paid?: 'paid' | 'pending') => {
    cart.clear();
    void cache.invalidateQueries({ queryKey: ['my-orders'] });
    void cache.invalidateQueries({ queryKey: ['products'] });
    router.replace({ pathname: '/success', params: { number: o.number, total: String(o.total), paid: paid ?? '' } });
  };

  const submit = async () => {
    setTried(true);
    if (!valid.name || !valid.phone || !valid.address) return toast('নাম, মোবাইল নম্বর ও পূর্ণ ঠিকানা দিন', true);
    if (!zone) return toast('ডেলিভারি এলাকা নির্বাচন করুন', true);
    if (!delivery.data) return toast((delivery.error as Error)?.message || 'ডেলিভারি তথ্য যাচাই হচ্ছে, একটু পরে আবার চাপুন', true);
    if (rating.isFetching || checking) return toast('যাচাই হচ্ছে, একটু পরে আবার চাপুন', true);
    setBusy(true);
    try {
      const order = await placeOrder({ lines: cart.lines, name: name.trim(), phone: phone.trim(), address: address.trim(), zone, shipping, subtotal: cart.subtotal, total,
        coupon: discount ? coupon : null, advance, risk: rating.data ? Math.max(0, 100 - rating.data.rating) : 0 });
      await remember(order.number);
      if (!advance) return done(order);
      let paid = false;
      try {
        const back = await pay(await paymentUrl(order.id, advance, name.trim(), fullPhone(phone)), [PAY_RETURN, PAY_CANCEL]);
        const invoice = back?.startsWith(PAY_RETURN) ? /[?&]invoice_id=([^&#]+)/.exec(back)?.[1] : undefined;
        if (invoice) paid = !!(await fn<any>('uddoktapay', { action: 'verify', invoice_id: decodeURIComponent(invoice) }))?.success;
      } catch (e) { toast((e as Error).message, true); }
      // The order is saved either way; an unpaid advance can be paid from the order's page.
      done(order, paid ? 'paid' : 'pending');
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  if (!cart.lines.length) return <Screen title="চেকআউট" back><Empty icon="cart-outline" title="কার্ট খালি" action={<Button small title="শপিং করুন" onPress={() => router.replace('/shop')} />} /></Screen>;

  return (
    <Screen title="চেকআউট" back footer={<Button title={`অর্ডার কনফার্ম করুন · ${taka(total)}`} busy={busy} onPress={submit} />}>
      <Card>
        <T size={16} weight="800">ডেলিভারির ঠিকানা</T>
        <Field label="পুরো নাম" testID="name" value={name} onChangeText={setName} placeholder="আপনার নাম লিখুন" error={tried && !valid.name ? 'নাম লিখুন' : undefined} />
        <Field label="মোবাইল নম্বর" testID="phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="01XXXXXXXXX" error={(tried || phone.length >= 11) && !valid.phone ? 'সঠিক মোবাইল নম্বর দিন' : undefined} />
        <Field label="সম্পূর্ণ ঠিকানা" testID="address" value={address} onChangeText={setAddress} multiline placeholder="বাসা, রোড, এলাকা, থানা, জেলা" error={tried && !valid.address ? 'পূর্ণ ঠিকানা লিখুন' : undefined} />
      </Card>

      <Card>
        <T size={16} weight="800">ডেলিভারি এলাকা</T>
        {ZONES.map(([value, label]) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: zone === value }} onPress={() => setZone(value)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: R.md, borderWidth: 2, borderColor: zone === value ? C.blue : tried && !zone ? C.red : C.line }}>
            <Icon name={zone === value ? 'radio-button-on' : 'radio-button-off'} color={zone === value ? C.blue : C.faint} />
            <T weight="700" style={{ flex: 1 }}>{label}</T>
            <T weight="800" color={free ? C.green : C.ink}>{free ? 'ফ্রি' : taka(deliveryCost(value, settings?.shipping_rates, false))}</T>
          </Pressable>
        ))}
      </Card>

      <Card>
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="কুপন কোড (যদি থাকে)" value={code} onChangeText={setCode} autoCapitalize="characters" /></View>
          <Button kind="outline" title="প্রয়োগ" busy={checking} onPress={() => void apply(code)} />
        </Row>
        {discount > 0 && <Row between><T size={13} weight="700" color={C.green}>{`${coupon!.code} — ${taka(discount)} ছাড়`}</T><Pressable accessibilityLabel="Remove coupon" hitSlop={8} onPress={() => { setCoupon(null); setCode(''); }}><Icon name="close-circle" color={C.faint} /></Pressable></Row>}
      </Card>

      <Card>
        <T size={16} weight="800">অর্ডার সারাংশ</T>
        {cart.lines.map((l) => <Line key={`${l.productId}-${l.color}`} label={`${l.name}${l.color ? ` (${l.color})` : ''} × ${l.qty}`} value={taka(l.price * l.qty)} />)}
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Line label="সাবটোটাল" value={taka(cart.subtotal)} />
        <Line label="ডেলিভারি চার্জ" value={free ? 'ফ্রি' : zone ? taka(shipping) : '—'} />
        {discount > 0 && <Line label="কুপন ছাড়" value={`−${taka(discount)}`} color={C.green} />}
        <Line strong label="মোট" value={taka(total)} />
      </Card>

      {delivery.isError && <Notice tone="red" icon="alert-circle" title={(delivery.error as Error).message} />}
      {advance > 0 && <Notice icon="card-outline" title={`${taka(advance)} অগ্রিম পেমেন্ট লাগবে`} text="আপনার আগের ডেলিভারি হিস্টোরির কারণে। কনফার্ম করলে পেমেন্ট পেজ খুলবে।" />}
    </Screen>
  );
}
