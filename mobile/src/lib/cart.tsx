/** Products picked for the next order; kept on the phone until the order is placed. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/auth/AuthProvider';
import { addToLines, type CartLine } from './cartLines';
import type { Product } from './catalog';

interface Value {
  lines: CartLine[]; count: number;
  add: (p: Product, variantId?: string | null, quantity?: number) => void;
  update: (key: string, patch: Partial<CartLine>) => void;
  remove: (key: string) => void;
  clear: () => void;
}
const Ctx = createContext<Value | null>(null);
export const useCart = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart outside CartProvider');
  return v;
};

export function CartProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [lines, setLines] = useState<CartLine[]>([]);
  const loadedFor = useRef('');
  useEffect(() => {
    loadedFor.current = '';
    setLines([]);
    if (!userId) return;
    AsyncStorage.getItem('ab_cart').then((raw) => {
      try { const saved = raw ? JSON.parse(raw) : null; if (saved?.userId === userId) setLines(saved.lines); } catch { /* ignore */ }
      loadedFor.current = userId;
    });
  }, [userId]);
  useEffect(() => {
    if (userId && loadedFor.current === userId) void AsyncStorage.setItem('ab_cart', JSON.stringify({ userId, lines }));
  }, [lines, userId]);

  const add = useCallback((p: Product, variantId?: string | null, quantity = 1) => setLines((ls) => addToLines(ls, p, variantId, quantity)), []);
  const update = useCallback((key: string, patch: Partial<CartLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))), []);
  const remove = useCallback((key: string) => setLines((ls) => ls.filter((l) => l.key !== key)), []);
  const clear = useCallback(() => setLines([]), []);
  const value = useMemo(() => ({ lines, count: lines.reduce((s, l) => s + l.quantity, 0), add, update, remove, clear }), [lines, add, update, remove, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
