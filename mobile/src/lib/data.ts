/** The queries shared by several screens. */
import { useQuery } from '@tanstack/react-query';
import { db, rpc } from './api';
import { PRODUCT_SELECT, toProducts } from './catalog';
import type { Home } from './types';

export const useHome = () => useQuery({ queryKey: ['home'], queryFn: () => rpc<Home>('reseller_home'), refetchInterval: 60_000 });
export const useProducts = () => useQuery({ queryKey: ['products'], staleTime: 60_000, queryFn: async () => toProducts(await db<any[]>({ table: 'product_reseller_prices', select: PRODUCT_SELECT })) });
export const useReseller = () => useQuery({ queryKey: ['reseller'], queryFn: () => db<any>({ table: 'resellers', single: true, limit: 1 }) });
