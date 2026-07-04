'use client';

import Link from 'next/link';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { slugify } from '@/lib/slug';
import { Skeleton } from '@/components/ui/Skeleton';

export default function CategoryListPage() {
  const { data: products, isLoading } = useActiveProductsQuery();
  const categories = Array.from(new Set((products ?? []).map((p) => p.category))).sort((a, b) =>
    a.localeCompare(b)
  );

  return (
    <div className="p-4">
      <h1 className="mb-3 text-lg font-semibold text-neutral-900">Kategori</h1>
      {isLoading ? (
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {categories.map((category) => (
            <Link
              key={category}
              href={`/kategori/${slugify(category)}`}
              className="flex h-16 items-center justify-center rounded-lg border border-neutral-200 text-sm font-medium text-neutral-800 hover:border-neutral-900"
            >
              {category}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
