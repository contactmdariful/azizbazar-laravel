import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { unitPrice, type Tier } from './rules';

export interface Line { productId: string; slug: string; name: string; base: number; price: number; qty: number; color?: string; image?: string; tiers?: Tier[] }
export const MAX_QTY = 10;
const priced = (l: Line): Line => ({ ...l, price: unitPrice(l.base, l.tiers, l.qty) });
const same = (a: Line, id: string, color?: string) => a.productId === id && a.color === color;

interface Cart {
  lines: Line[]; count: number; subtotal: number;
  add: (l: Line) => void; setQty: (id: string, color: string | undefined, qty: number) => void; clear: () => void;
}
const Ctx = createContext<Cart>(null as unknown as Cart);
export const useCart = () => useContext(Ctx);
const KEY = 'ab_shop_cart';

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => { const saved = raw ? JSON.parse(raw) : []; if (Array.isArray(saved)) setLines((now) => (now.length ? now : saved)); }).catch(() => {}).finally(() => setLoaded(true));
  }, []);
  useEffect(() => { if (loaded) void AsyncStorage.setItem(KEY, JSON.stringify(lines)).catch(() => {}); }, [lines, loaded]);

  const value = useMemo<Cart>(() => ({
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: lines.reduce((n, l) => n + l.price * l.qty, 0),
    add: (line) => setLines((now) => {
      const at = now.findIndex((l) => same(l, line.productId, line.color));
      if (at < 0) return [...now, priced(line)];
      return now.map((l, i) => (i === at ? priced({ ...line, qty: Math.min(MAX_QTY, l.qty + line.qty) }) : l));
    }),
    setQty: (id, color, qty) => setLines((now) => (qty <= 0 ? now.filter((l) => !same(l, id, color)) : now.map((l) => (same(l, id, color) ? priced({ ...l, qty: Math.min(MAX_QTY, qty) }) : l)))),
    clear: () => setLines([]),
  }), [lines]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
