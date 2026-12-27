/** Data cache kept on the phone, so screens open instantly with the last data while fresh data loads. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 24 * 3600_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) },
  },
});
const CACHE_KEY = 'ab_query_cache';
export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: CACHE_KEY, throttleTime: 2000 });
export const clearSavedData = async () => { try { await AsyncStorage.multiRemove([CACHE_KEY, 'ab_cart']); } catch { /* nothing saved */ } };
