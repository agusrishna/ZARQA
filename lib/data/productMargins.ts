'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { ProductMargin } from '@/lib/seller/voucherMargin';

const MAX_PRODUCTS = 500;

// Active products with their cost price (owner only: costs/ is owner-read).
export function useProductMargins(enabled: boolean) {
  const [state, setState] = useState<{ products?: ProductMargin[]; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getDocs(query(collection(db, 'products'), where('isActive', '==', true), limit(MAX_PRODUCTS)))
      .then((snap) => Promise.all(snap.docs.map(async (product) => {
        const cost = await getDoc(doc(db, 'products', product.id, 'costs', 'current'));
        const hpp = cost.data()?.base_hpp;
        return {
          id: product.id, name: String(product.data().name ?? 'Produk'), price: Number(product.data().price ?? 0),
          hpp: typeof hpp === 'number' && hpp > 0 ? hpp : null,
        };
      })))
      .then((products) => { if (active) setState({ products }); })
      .catch(() => { if (active) setState({ error: 'HPP produk belum dapat dimuat, jadi margin voucher tidak diperiksa.' }); });
    return () => { active = false; };
  }, [enabled]);
  return state;
}
