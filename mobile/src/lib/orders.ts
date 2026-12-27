import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { rpc } from './api';
import { isoDay } from './format';
import type { Orders } from './types';

export interface OrderFilter { status: string; search: string; range: 'all' | 'today' | '7d' | '30d'; notes: '' | 'team' | 'mine'; source: '' | 'website' | 'panel' | 'landing' }
export const noFilter: OrderFilter = { status: 'all', search: '', range: 'all', notes: '', source: '' };
export const fromDay = (range: OrderFilter['range'], now = new Date()) =>
  range === 'all' ? undefined : isoDay(new Date(now.getTime() - ({ today: 0, '7d': 6, '30d': 29 }[range]) * 864e5));

export const useOrders = (f: OrderFilter) => useInfiniteQuery({
  queryKey: ['orders', f], initialPageParam: 1, refetchInterval: 90_000, placeholderData: keepPreviousData,
  queryFn: ({ pageParam }) => rpc<Orders>('reseller_orders', { _status: f.status, _search: f.search, _from: fromDay(f.range), _notes: f.notes, _source: f.source, _page: pageParam }),
  getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
});
