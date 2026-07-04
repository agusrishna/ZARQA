'use client';

import { useEffect, useState } from 'react';
import { collection, documentId, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useWishlistIds } from '@/lib/data/wishlist';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { Skeleton } from '@/components/ui/Skeleton';
import type { Product } from '@/lib/types/product';

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export default function WishlistPage() {
  const { user, loading: authLoading } = useAuth();
  const { ids, loading: idsLoading } = useWishlistIds();
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    if (ids.length === 0) return;
    let cancelled = false;
    Promise.all(
      chunk(ids, 30).map((batch) =>
        getDocs(query(collection(db, 'products'), where(documentId(), 'in', batch)))
      )
    ).then((snaps) => {
      if (cancelled) return;
      const all = snaps.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
      setProducts(all);
      setLoadingProducts(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ids]);

  if (!authLoading && !user) {
    return (
      <p className="p-6 text-center text-sm text-neutral-500">
        <a href="/login" className="font-semibold text-neutral-900 underline">Masuk</a> untuk melihat wishlist Anda.
      </p>
    );
  }

  const displayProducts = ids.length === 0 ? [] : products;
  const loading = ids.length === 0 ? false : idsLoading || loadingProducts;

  return (
    <div>
      <h1 className="p-4 text-lg font-semibold text-neutral-900">Wishlist</h1>
      {loading ? (
        <div className="grid grid-cols-2 gap-3 p-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square w-full" />
          ))}
        </div>
      ) : (
        <ProductGrid products={displayProducts} />
      )}
    </div>
  );
}
