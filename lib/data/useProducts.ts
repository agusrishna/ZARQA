'use client';

import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';

async function fetchActiveProducts(): Promise<Product[]> {
  const snap = await getDocs(query(collection(db, 'products'), where('isActive', '==', true)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
}

export function useActiveProductsQuery() {
  return useQuery({ queryKey: ['products', 'active'], queryFn: fetchActiveProducts });
}
