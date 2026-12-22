'use client';

import { useCallback, useEffect, useState } from 'react';
import { arrayRemove, arrayUnion, collection, deleteField, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';
import { MAX_TOP_PICKS, parseTopPicks, togglePick, type TopPicks } from '@/lib/storefront/topPicks';

// The product list loads the whole catalogue so its tabs can count; a larger shop needs search on the server.
export const PRODUCTS_READ = 500;

export function useSellerProducts() {
  const [state, setState] = useState<{ products?: Product[]; full?: boolean; error?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    getDocs(query(collection(db, 'products'), orderBy('createdAt', 'desc'), limit(PRODUCTS_READ))).then(
      (snap) => { if (live) setState({ products: snap.docs.map((d) => ({ ...(d.data() as Omit<Product, 'id'>), id: d.id })), full: snap.size === PRODUCTS_READ }); },
      () => { if (live) setState({ error: true }); },
    );
    return () => { live = false; };
  }, [attempt]);
  const reload = useCallback(() => { setState({}); setAttempt((n) => n + 1); }, []);
  const patch = useCallback((id: string, change: Partial<Product>) => setState((current) => ({
    ...current, products: current.products?.map((product) => (product.id === id ? { ...product, ...change } : product)),
  })), []);
  return { ...state, reload, patch };
}

// Showing or hiding a product by hand also ends its schedule.
export function setProductActive(id: string, isActive: boolean) {
  return updateDoc(doc(db, 'products', id), { isActive, publishAt: deleteField(), updatedAt: serverTimestamp() });
}

const picksRef = doc(db, 'zarqa_storefront', 'top_picks');

export function useTopPicks() {
  const [picks, setPicks] = useState<TopPicks>();
  useEffect(() => onSnapshot(picksRef, (snap) => setPicks(parseTopPicks(snap.data())), () => setPicks(undefined)), []);
  return picks;
}

/** Adds or removes one product; true when it is a pick afterwards. */
export async function toggleTopPick(picks: TopPicks, id: string): Promise<boolean> {
  const next = togglePick(picks.productIds, id);
  if (next === picks.productIds) throw new Error(`Top Picks sudah berisi ${MAX_TOP_PICKS} produk. Lepas satu dulu.`);
  const added = next.includes(id);
  await setDoc(picksRef, { title: picks.title, productIds: added ? arrayUnion(id) : arrayRemove(id), updatedAt: serverTimestamp() }, { merge: true });
  return added;
}
