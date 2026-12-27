import React, { createContext, useContext, useState, ReactNode, useCallback, useEffect } from 'react';
import { unitPrice, type QuantityTier } from '@/lib/quantityTiers';
import { trackAd } from '@/lib/trackingHub';
import { trackMetaEvent } from '@/lib/metaPixel';

export interface CartItem {
  productId: string;
  productName: string;
  price: number;
  size?: string;
  color?: string;
  colorHex?: string;
  quantity: number;
  imageUrl?: string;
  /** Normal price per piece; `price` is the price per piece after a quantity offer. */
  basePrice?: number;
  /** "Buy more, pay less" tiers of the product (Admin → Products → Quantity offer). */
  tiers?: QuantityTier[];
}

/** The price per piece for this line's quantity (quantity offer), never above the normal price. */
const priced = (item: CartItem): CartItem => {
  if (!item.tiers?.length) return item;
  const base = typeof item.basePrice === 'number' ? item.basePrice : item.price;
  return { ...item, basePrice: base, price: unitPrice(base, item.tiers, item.quantity) };
};

interface CartContextType {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (productId: string, size?: string, color?: string) => void;
  updateQuantity: (productId: string, size: string | undefined, quantity: number, color?: string) => void;
  clearCart: () => void;
  getCartTotal: () => number;
  getItemCount: () => number;
  // Checkout modal state
  isCheckoutOpen: boolean;
  setCheckoutOpen: (open: boolean) => void;
  // Legacy support
  item: CartItem | null;
  setItem: (item: CartItem | null) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'mf_cart_v1';

const isValidCartItem = (item: any): item is CartItem => {
  return (
    typeof item === 'object' &&
    item !== null &&
    typeof item.productId === 'string' &&
    typeof item.productName === 'string' &&
    typeof item.price === 'number' &&
    typeof item.quantity === 'number' &&
    item.quantity > 0
  );
};

const loadCartFromStorage = (): CartItem[] => {
  try {
    const stored = localStorage.getItem(CART_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidCartItem);
  } catch {
    return [];
  }
};

const saveCartToStorage = (items: CartItem[]): void => {
  try {
    if (items.length === 0) {
      localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {}
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<CartItem[]>(() => loadCartFromStorage());
  const [isCheckoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    saveCartToStorage(items);
  }, [items]);

  const addItem = useCallback((newItem: CartItem) => {
    trackMetaEvent('AddToCart', {
      content_ids: [newItem.productId],
      content_name: newItem.productName,
      content_type: 'product',
      value: newItem.price * newItem.quantity,
      currency: 'BDT',
      num_items: newItem.quantity,
    });
    trackAd('add_to_cart', { value: newItem.price * newItem.quantity, items: [{ id: newItem.productId, name: newItem.productName, price: newItem.price, quantity: newItem.quantity }] });

    setItems(currentItems => {
      const existingIndex = currentItems.findIndex(
        item => item.productId === newItem.productId && 
                item.color === newItem.color
      );

      if (existingIndex !== -1) {
        const updated = [...currentItems];
        updated[existingIndex] = priced({
          ...updated[existingIndex],
          ...(newItem.tiers ? { tiers: newItem.tiers, basePrice: newItem.basePrice ?? newItem.price } : {}),
          quantity: updated[existingIndex].quantity + newItem.quantity
        });
        return updated;
      }

      return [...currentItems, priced(newItem)];
    });
  }, []);

  const removeItem = useCallback((productId: string, size?: string, color?: string) => {
    setItems(currentItems => 
      currentItems.filter(item => !(
        item.productId === productId && 
        item.color === color
      ))
    );
  }, []);

  const updateQuantity = useCallback((productId: string, size: string | undefined, quantity: number, color?: string) => {
    if (quantity <= 0) {
      removeItem(productId, size, color);
      return;
    }

    setItems(currentItems =>
      currentItems.map(item =>
        item.productId === productId && item.color === color
          ? priced({ ...item, quantity })
          : item
      )
    );
  }, [removeItem]);

  const clearCart = useCallback(() => {
    setItems([]);
    try { localStorage.removeItem(CART_STORAGE_KEY); } catch {}
  }, []);

  const getCartTotal = useCallback(() => {
    return items.reduce((total, item) => total + item.price * item.quantity, 0);
  }, [items]);

  const getItemCount = useCallback(() => {
    return items.reduce((count, item) => count + item.quantity, 0);
  }, [items]);

  const item = items.length > 0 ? items[0] : null;
  
  const setItem = useCallback((newItem: CartItem | null) => {
    if (newItem) {
      setItems([newItem]);
    } else {
      setItems([]);
    }
  }, []);

  return (
    <CartContext.Provider value={{ 
      items, 
      addItem, 
      removeItem, 
      updateQuantity, 
      clearCart, 
      getCartTotal,
      getItemCount,
      isCheckoutOpen,
      setCheckoutOpen,
      item, 
      setItem 
    }}>
      {children}
    </CartContext.Provider>
  );
};

const EMPTY_CART: CartContextType = {
  items: [],
  addItem: () => {},
  removeItem: () => {},
  updateQuantity: () => {},
  clearCart: () => {},
  getCartTotal: () => 0,
  getItemCount: () => 0,
  isCheckoutOpen: false,
  setCheckoutOpen: () => {},
  item: null,
  setItem: () => {},
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    // During HMR the context can momentarily be undefined – return safe defaults
    console.warn('useCart called outside CartProvider (likely HMR), returning defaults');
    return EMPTY_CART;
  }
  return context;
};
