import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { ResellerProduct, ResellerVariant, variantLabel } from '@/components/reseller/useResellerProducts';

export type ResellerCartLine = {
  key: string;
  product_id: string;
  name_en: string;
  image?: string;
  price: number;
  reseller_price: number;
  suggested_selling_price: number | null;
  variant_id: string | null;
  variant_label: string;
  max_stock: number;
  quantity: number;
};

interface ResellerCartContextValue {
  lines: ResellerCartLine[];
  addProduct: (product: ResellerProduct, variantId?: string | null, quantity?: number) => void;
  updateLine: (key: string, patch: Partial<ResellerCartLine>) => void;
  removeLine: (key: string) => void;
  clear: () => void;
  count: number;
}

const ResellerCartContext = createContext<ResellerCartContextValue | null>(null);

const STORAGE_KEY = 'reseller_cart_v1';

const load = (): ResellerCartLine[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const ResellerCartProvider = ({ children }: { children: ReactNode }) => {
  const [lines, setLines] = useState<ResellerCartLine[]>(load);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(lines)); } catch { /* storage unavailable — cart just won't survive a reload */ }
  }, [lines]);

  const addProduct = useCallback((product: ResellerProduct, variantId?: string | null, quantity = 1) => {
    const variant: ResellerVariant | undefined = variantId
      ? product.variants.find((v) => v.id === variantId)
      : product.variants.find((v) => v.stock > 0) || product.variants[0];
    const resolvedVariantId = variant?.id ?? null;
    setLines((ls) => {
      const existing = ls.find((l) => l.product_id === product.id && l.variant_id === resolvedVariantId);
      if (existing) {
        const max = existing.max_stock || 999;
        return ls.map((l) => (l.key === existing.key ? { ...l, quantity: Math.min(max, l.quantity + quantity) } : l));
      }
      return [...ls, {
        key: crypto.randomUUID(),
        product_id: product.id,
        name_en: product.name_en,
        image: product.images[0],
        price: product.price,
        reseller_price: product.reseller_price,
        suggested_selling_price: product.suggested_selling_price,
        variant_id: resolvedVariantId,
        variant_label: variant ? variantLabel(variant) : 'Default',
        max_stock: variant ? variant.stock : 999,
        quantity: Math.max(1, quantity),
      }];
    });
  }, []);

  const updateLine = useCallback((key: string, patch: Partial<ResellerCartLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }, []);

  const removeLine = useCallback((key: string) => {
    setLines((ls) => ls.filter((l) => l.key !== key));
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<ResellerCartContextValue>(() => ({
    lines, addProduct, updateLine, removeLine, clear, count: lines.reduce((s, l) => s + l.quantity, 0),
  }), [lines, addProduct, updateLine, removeLine, clear]);

  return <ResellerCartContext.Provider value={value}>{children}</ResellerCartContext.Provider>;
};

export const useResellerCart = () => {
  const ctx = useContext(ResellerCartContext);
  if (!ctx) throw new Error('useResellerCart must be used within a ResellerCartProvider');
  return ctx;
};
