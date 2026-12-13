import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";

export const SHOP_CACHE_KEY = "aziz_shop_cache_v1";
const MAX_BYTES = 1_500_000;
// Changes every build so data saved by an older version is discarded
export const SHOP_CACHE_BUSTER: string =
  typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "dev";

export const PERSISTED_KEYS = new Set([
  "products", "categories", "categories-grouped", "category-tree",
  "banners", "site-info", "theme-settings", "homepage-sections", "menu",
  "announcement-bar", "footer-settings", "footer-links", "shipping-rates",
]);

export function clearShopCache() {
  try { window.localStorage.removeItem(SHOP_CACHE_KEY); } catch { /* storage unavailable */ }
}

/** Storage wrapper that never throws: broken, oversize or unreadable data is dropped. */
export const safeStorage = {
  getItem(key: string): string | null {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.clientState?.queries)) {
        window.localStorage.removeItem(key);
        return null;
      }
      return raw;
    } catch {
      clearShopCache();
      return null;
    }
  },
  setItem(key: string, value: string) {
    try {
      if (value.length > MAX_BYTES) { window.localStorage.removeItem(key); return; }
      window.localStorage.setItem(key, value);
    } catch {
      clearShopCache();
    }
  },
  removeItem(key: string) {
    try { window.localStorage.removeItem(key); } catch { /* ignore */ }
  },
};

export const shopPersister = createSyncStoragePersister({
  storage: typeof window !== "undefined" ? safeStorage : undefined,
  key: SHOP_CACHE_KEY,
  throttleTime: 2000,
  retry: () => undefined,
});
