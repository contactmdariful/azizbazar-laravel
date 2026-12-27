import { MutationCache, QueryClient } from '@tanstack/react-query';

/**
 * Keeps every open screen in step with the server after a change, without a page reload.
 *
 * Before this, each screen had to remember which query keys to invalidate after a save; many did not (or
 * named the wrong key), so the change only showed after a reload. Now:
 *  - every successful mutation refreshes the queries that are on screen (and marks the rest stale), and
 *  - a table write made outside a mutation (the data client fires `az:data-changed`) does the same when it
 *    follows a click or key press, so a write done while loading data can never start a refresh loop.
 * Opt out per mutation with `meta: { refresh: false }`, or per query with `meta: { autoRefresh: false }`.
 */
const DEBOUNCE_MS = 250;
const MIN_GAP_MS = 1000;
const USER_WINDOW_MS = 4000;

export function createAppQueryClient(): QueryClient {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastRun = 0;
  let lastInput = 0;
  let client: QueryClient;

  const schedule = () => {
    clearTimeout(timer);
    const wait = Math.max(DEBOUNCE_MS, lastRun + MIN_GAP_MS - Date.now());
    timer = setTimeout(() => {
      lastRun = Date.now();
      void client.invalidateQueries({ refetchType: 'active', predicate: (q) => (q.meta as { autoRefresh?: boolean } | undefined)?.autoRefresh !== false });
    }, wait);
  };

  client = new QueryClient({
    mutationCache: new MutationCache({
      onSuccess: (_d, _v, _c, mutation) => {
        if ((mutation.meta as { refresh?: boolean } | undefined)?.refresh === false) return;
        schedule();
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 24 * 60 * 60 * 1000,
        refetchOnWindowFocus: true,
      },
    },
  });

  if (typeof window !== 'undefined') {
    const mark = () => { lastInput = Date.now(); };
    window.addEventListener('pointerdown', mark, true);
    window.addEventListener('keydown', mark, true);
    window.addEventListener('az:data-changed', () => { if (Date.now() - lastInput < USER_WINDOW_MS) schedule(); });
  }
  return client;
}
