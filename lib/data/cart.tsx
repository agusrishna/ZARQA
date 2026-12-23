'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, onSnapshot, runTransaction } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { Cart, CartItem } from '@/lib/types/cart';
import { trackVisit } from '@/lib/analytics/visits';

type CartLine = Pick<CartItem, 'productId' | 'sku'>;
type CartQuantity = CartLine & Pick<CartItem, 'quantity'>;
type NewCartItem = Omit<CartItem, 'selected'>;

function sameLine(a: CartLine, b: CartLine) {
  return a.productId === b.productId && a.sku === b.sku;
}

async function updateCart(uid: string | null, change: (items: CartItem[]) => CartItem[]) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Login is required to update the cart.');
  const ref = doc(db, 'carts', uid);
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    const items = (snapshot.data() as Cart | undefined)?.items ?? [];
    const next = change(items);
    transaction.set(ref, { items: next, updatedAt: Date.now() } satisfies Cart, { merge: true });
  });
}

const EMPTY_ITEMS: CartItem[] = [];
const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);

function useCartState() {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.uid ?? null;
  const [snapshot, setSnapshot] = useState<{ uid: string; items: CartItem[]; error: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, 'carts', uid), result => {
      const data = result.data() as Cart | undefined;
      setSnapshot({ uid, items: data?.items ?? EMPTY_ITEMS, error: false });
    }, () => setSnapshot({ uid, items: EMPTY_ITEMS, error: true }));
  }, [uid, attempt]);

  const current = snapshot?.uid === uid ? snapshot : null;
  const items = current?.items ?? EMPTY_ITEMS;
  const selectedItems = items.filter(item => item.selected);

  /** Shows the change at once; if saving fails, the saved cart is read again. */
  function optimistic(change: (items: CartItem[]) => CartItem[]) {
    setSnapshot(previous => previous && previous.uid === uid ? { ...previous, items: change(previous.items) } : previous);
    return updateCart(uid, change).catch((error: unknown) => {
      setAttempt(value => value + 1);
      throw error;
    });
  }

  return {
    items,
    selectedItems,
    selectedSubtotal: selectedItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    loading: authLoading || (uid !== null && current === null),
    loadError: current?.error ?? false,
    retryLoad() {
      setSnapshot(null);
      setAttempt(value => value + 1);
    },
    addItems(additions: NewCartItem[]) {
      for (const addition of additions) trackVisit({ type: 'add_to_cart', productId: addition.productId });
      return updateCart(uid, existing => {
        const next = [...existing];
        for (const addition of additions) {
          const index = next.findIndex(item => sameLine(item, addition));
          if (index === -1) {
            next.push({ ...addition, selected: true });
          } else {
            const previous = next[index];
            next[index] = { ...previous, quantity: previous.quantity + addition.quantity };
          }
        }
        return next;
      });
    },
    adjustQuantity(line: CartLine, delta: -1 | 1, maxQuantity: number) {
      return optimistic(existing => existing.map(item => {
        if (!sameLine(item, line)) return item;
        const quantity = delta < 0
          ? Math.max(1, item.quantity - 1)
          : Math.max(item.quantity, Math.min(maxQuantity, item.quantity + 1));
        return { ...item, quantity };
      }));
    },
    removeItem(line: CartLine) {
      return optimistic(existing => existing.filter(item => !sameLine(item, line)));
    },
    removeItems(lines: CartLine[]) {
      return optimistic(existing => existing.filter(item => !lines.some(line => sameLine(item, line))));
    },
    /** Swap a line to another size or colour, merging into a line that already has it. */
    changeVariant(line: CartLine, next: Pick<CartItem, 'sku' | 'size' | 'color' | 'price'>) {
      return updateCart(uid, existing => {
        const current = existing.find(item => sameLine(item, line));
        if (!current || current.sku === next.sku) return existing;
        const target = { ...current, ...next };
        const rest = existing.filter(item => !sameLine(item, line));
        const twin = rest.findIndex(item => sameLine(item, target));
        if (twin === -1) return existing.map(item => sameLine(item, line) ? target : item);
        rest[twin] = { ...rest[twin], quantity: rest[twin].quantity + current.quantity };
        return rest;
      });
    },
    removePurchased(purchased: CartQuantity[]) {
      return updateCart(uid, existing => existing.flatMap(item => {
        const bought = purchased.find(line => sameLine(item, line));
        if (!bought) return [item];
        const remaining = item.quantity - bought.quantity;
        return remaining > 0 ? [{ ...item, quantity: remaining }] : [];
      }));
    },
    setSelected(line: CartLine, selected: boolean) {
      return optimistic(existing => existing.map(item => sameLine(item, line) ? { ...item, selected } : item));
    },
    toggleSelectAll(selected: boolean) {
      return optimistic(existing => existing.map(item => ({ ...item, selected })));
    },
  };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const cart = useCartState();
  return <CartContext.Provider value={cart}>{children}</CartContext.Provider>;
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error('useCart requires CartProvider.');
  return cart;
}
