/** Order numbers placed from this phone, so a guest can see them without signing in. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { fn } from './api';
import { useSession } from './session';
import type { Order } from './shop';

const KEY = 'ab_shop_orders';
export async function savedNumbers(): Promise<string[]> {
  try { const v = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export async function remember(number: string) {
  const all = [number, ...(await savedNumbers()).filter((n) => n !== number)].slice(0, 20);
  await AsyncStorage.setItem(KEY, JSON.stringify(all)).catch(() => {});
}
export const findOrder = async (number: string) => (await fn<{ orders: Order[] }>('track-order', { order_number: number })).orders?.[0] ?? null;

/** Signed in: every order on the customer's number. Guest: the orders placed from this phone. */
export function useMyOrders() {
  const session = useSession();
  return useQuery({
    queryKey: ['my-orders', session?.phone ?? 'guest'], staleTime: 30_000,
    queryFn: async () => {
      if (session) return (await fn<{ orders: Order[] }>('track-order', { phone: session.phone })).orders ?? [];
      const found = await Promise.all((await savedNumbers()).map((n) => findOrder(n)));
      return found.filter(Boolean) as Order[];
    },
  });
}
