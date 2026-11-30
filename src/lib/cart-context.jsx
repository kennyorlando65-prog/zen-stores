import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';

const CartCtx = createContext(null);
const KEY = 'zen.cart.v1';

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(read);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(cart));
    } catch {
      /* storage full or blocked \u2014 cart still works for this session */
    }
  }, [cart]);

  const add = useCallback((product, qty = 1, variant = null) => {
    setCart((prev) => {
      const key = `${product.id}::${variant || ''}`;
      const found = prev.find((l) => l.key === key);
      if (found) {
        return prev.map((l) =>
          l.key === key ? { ...l, qty: Math.min(l.qty + qty, product.quantity || 99) } : l
        );
      }
      return [
        ...prev,
        { key, product, qty: Math.min(qty, product.quantity || 99), variant },
      ];
    });
  }, []);

  const setQty = useCallback((key, qty) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: Math.max(0, qty) } : l))
        .filter((l) => l.qty > 0)
    );
  }, []);

  const remove = useCallback((key) => {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }, []);

  const clear = useCallback(() => setCart([]), []);

  const count = useMemo(() => cart.reduce((s, l) => s + l.qty, 0), [cart]);

  const value = useMemo(
    () => ({ cart, add, setQty, remove, clear, count }),
    [cart, add, setQty, remove, clear, count]
  );

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart() {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
