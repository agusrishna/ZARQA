'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export const alertId = (productId: string, sku: string) => `${productId}__${sku}`;

// SKUs of this product the buyer asked to hear about when back in stock.
export function useStockAlerts(uid: string | undefined, productId: string) {
  const [state, setState] = useState<{ key?: string; skus: string[] }>({ skus: [] });
  const key = uid ? `${uid}/${productId}` : undefined;
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(query(collection(db, 'users', uid, 'stock_alerts'), where('productId', '==', productId)),
      (snap) => setState({ key: `${uid}/${productId}`, skus: snap.docs.map((d) => String(d.data().sku)) }),
      () => setState({ key: `${uid}/${productId}`, skus: [] }));
  }, [uid, productId]);
  return state.key === key ? state.skus : [];
}

export function setStockAlert(uid: string, productId: string, sku: string, on: boolean) {
  const ref = doc(db, 'users', uid, 'stock_alerts', alertId(productId, sku));
  return on ? setDoc(ref, { productId, sku, createdAt: serverTimestamp() }) : deleteDoc(ref);
}
