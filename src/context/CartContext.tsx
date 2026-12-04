import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { CartItem } from '../types';

interface CartContextValue {
  items: CartItem[];
  totalCount: number;
  subtotal: number;
  isDrawerOpen: boolean;
  toastMessage: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  addToCart: (item: Omit<CartItem, 'cartKey'>) => void;
  updateQuantity: (cartKey: string, delta: number) => void;
  updateSwallow: (cartKey: string, swallow: string) => void;
  removeItem: (cartKey: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = 'bigname_restaurant_cart_v1';

export function buildCartKey(
  menuItemId: number,
  variantId: number | null,
  swallowChoice: string | null,
  extras: Array<{ id: number }>
): string {
  const extraIds = extras.map((e) => e.id).sort((a, b) => a - b).join(',');
  return `${menuItemId}|v:${variantId ?? 'base'}|s:${swallowChoice ?? ''}|e:${extraIds}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const addToCart = (incoming: Omit<CartItem, 'cartKey'>) => {
    const key = buildCartKey(
      incoming.menuItemId,
      incoming.variantId,
      incoming.swallowChoice,
      incoming.extras
    );

    setItems((prev) => {
      const existing = prev.find((it) => it.cartKey === key);
      if (existing) {
        return prev.map((it) =>
          it.cartKey === key ? { ...it, quantity: Math.min(50, it.quantity + incoming.quantity) } : it
        );
      }
      return [...prev, { ...incoming, cartKey: key }];
    });

    setToastMessage(`Added ${incoming.name} to cart`);
  };

  const updateQuantity = (cartKey: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((it) => (it.cartKey === cartKey ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  };

  const updateSwallow = (cartKey: string, swallow: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.cartKey !== cartKey) return it;
        const newKey = buildCartKey(it.menuItemId, it.variantId, swallow, it.extras);
        return { ...it, swallowChoice: swallow, cartKey: newKey };
      })
    );
  };

  const removeItem = (cartKey: string) => {
    setItems((prev) => prev.filter((it) => it.cartKey !== cartKey));
  };

  const clearCart = () => {
    setItems([]);
  };

  const totalCount = useMemo(() => items.reduce((sum, it) => sum + it.quantity, 0), [items]);
  const subtotal = useMemo(
    () =>
      items.reduce((sum, it) => {
        const extrasCost = it.extras.reduce((eSum, ex) => eSum + ex.price, 0);
        return sum + (it.basePrice + extrasCost) * it.quantity;
      }, 0),
    [items]
  );

  return (
    <CartContext.Provider
      value={{
        items,
        totalCount,
        subtotal,
        isDrawerOpen,
        toastMessage,
        openDrawer: () => setIsDrawerOpen(true),
        closeDrawer: () => setIsDrawerOpen(false),
        addToCart,
        updateQuantity,
        updateSwallow,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
