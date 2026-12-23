'use client';

import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';

async function fetchActiveProducts(): Promise<Product[]> {
  const snap = await getDocs(query(collection(db, 'products'), where('isActive', '==', true)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
}

// Buyers browse the shared copy the server keeps; the database itself is the fallback.
async function fetchCatalog(): Promise<Product[]> {
  try {
    const response = await fetch('/api/catalog');
    if (response.ok) return (await response.json()) as Product[];
  } catch {
    // Read the database below.
  }
  return fetchActiveProducts();
}

export function useCatalogQuery() {
  return useQuery({ queryKey: ['products', 'catalog'], queryFn: fetchCatalog, staleTime: 60_000 });
}

export function useActiveProductsQuery() {
  return useQuery({ queryKey: ['products', 'active'], queryFn: fetchActiveProducts });
}
