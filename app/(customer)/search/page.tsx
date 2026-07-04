'use client';

import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { SearchBar } from '@/components/customer/SearchBar';
import { Skeleton } from '@/components/ui/Skeleton';

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchPageInner />
    </Suspense>
  );
}

function SearchPageInner() {
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const { data: products, isLoading } = useActiveProductsQuery();

  const results = useMemo(() => {
    if (!products) return [];
    if (!q.trim()) return products;
    const needle = q.trim().toLowerCase();
    return products.filter(
      (p) => p.name.toLowerCase().includes(needle) || p.category.toLowerCase().includes(needle)
    );
  }, [products, q]);

  return (
    <div>
      <SearchBar initialQuery={q} />
      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 p-3 md:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square w-full" />
          ))}
        </div>
      ) : (
        <>
          {q && <p className="px-4 pt-3 text-xs text-neutral-500">{results.length} hasil untuk &quot;{q}&quot;</p>}
          <ProductGrid products={results} />
        </>
      )}
    </div>
  );
}
