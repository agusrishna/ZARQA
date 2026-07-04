'use client';

import { use, useMemo } from 'react';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { slugify } from '@/lib/slug';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { Skeleton } from '@/components/ui/Skeleton';

export default function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: products, isLoading } = useActiveProductsQuery();

  const filtered = useMemo(
    () => (products ?? []).filter((p) => slugify(p.category) === slug),
    [products, slug]
  );
  const categoryName = filtered[0]?.category ?? decodeURIComponent(slug);

  return (
    <div>
      <h1 className="px-4 pt-4 text-lg font-semibold text-neutral-900">{categoryName}</h1>
      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 p-3 md:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square w-full" />
          ))}
        </div>
      ) : (
        <ProductGrid products={filtered} />
      )}
    </div>
  );
}
