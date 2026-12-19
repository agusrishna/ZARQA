'use client';

import { useEffect, useState } from 'react';
import { collection, documentId, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';

const EMPTY_PRODUCTS = new Map<string, Product>();
const PRODUCT_BATCH_SIZE = 30;

export function useCheckoutProducts(productIds: string[]) {
  const key = JSON.stringify([...new Set(productIds)].sort());
  const [snapshot, setSnapshot] = useState<{
    key: string;
    products: Map<string, Product>;
    status: 'loading' | 'ready' | 'error';
  }>({ key, products: EMPTY_PRODUCTS, status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  if (snapshot.key !== key) setSnapshot({ key, products: EMPTY_PRODUCTS, status: 'loading' });

  useEffect(() => {
    const ids: string[] = JSON.parse(key);
    if (ids.length === 0) return;
    const batchCount = Math.ceil(ids.length / PRODUCT_BATCH_SIZE);
    const received = new Map<number, Product[]>();
    const subscriptions = Array.from({ length: batchCount }, (_, index) => {
      const batch = ids.slice(index * PRODUCT_BATCH_SIZE, (index + 1) * PRODUCT_BATCH_SIZE);
      const selectedProducts = query(collection(db, 'products'), where(documentId(), 'in', batch));
      return onSnapshot(selectedProducts, { includeMetadataChanges: true }, result => {
        if (result.metadata.fromCache || result.metadata.hasPendingWrites) {
          received.delete(index);
          setSnapshot(current => current.key === key && current.status === 'ready'
            ? { key, products: EMPTY_PRODUCTS, status: 'loading' } : current);
          return;
        }
        received.set(index, result.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Product));
        if (received.size === batchCount) {
          const products = new Map([...received.values()].flat().map(product => [product.id, product]));
          setSnapshot({ key, products, status: 'ready' });
        }
      }, () => {
        received.delete(index);
        setSnapshot({ key, products: EMPTY_PRODUCTS, status: 'error' });
      });
    });
    return () => subscriptions.forEach(unsubscribe => unsubscribe());
  }, [key, attempt]);

  const current = snapshot?.key === key ? snapshot : null;
  return {
    products: current?.products ?? EMPTY_PRODUCTS,
    loading: key !== '[]' && (!current || current.status === 'loading'),
    failed: current?.status === 'error',
    retry() {
      setSnapshot({ key, products: EMPTY_PRODUCTS, status: 'loading' });
      setAttempt(value => value + 1);
    },
  };
}
