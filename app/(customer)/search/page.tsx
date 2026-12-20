'use client';

import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { SearchBar } from '@/components/customer/SearchBar';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  SEARCH_PAGE_SIZE, SEARCH_SORTS, parseSearchPage, parseSearchSort, searchHref, searchProducts, type SearchSort,
} from '@/lib/product/search';

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchPageInner />
    </Suspense>
  );
}

function SearchPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const q = (params.get('q') ?? '').slice(0, 100);
  const hasQuery = q.trim().length > 0;
  const sort = parseSearchSort(params.get('sort'), hasQuery);
  const page = parseSearchPage(params.get('page'));
  const { data: products, isLoading, isError } = useActiveProductsQuery();

  const results = useMemo(() => (products ? searchProducts(products, q, sort) : []), [products, q, sort]);
  const visible = results.slice(0, page * SEARCH_PAGE_SIZE);
  const sorts = SEARCH_SORTS.filter((option) => option.id !== 'relevance' || hasQuery);

  return (
    <div>
      <SearchBar key={q} initialQuery={q} sort={sort} />
      {isLoading ? (
        <div role="status" aria-label="Memuat produk" className="grid grid-cols-2 gap-3 p-3 md:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square w-full" />
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="p-6 text-center text-red-700">Produk belum dapat dimuat. Coba lagi.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
            <p className="text-xs text-neutral-500" aria-live="polite">
              {hasQuery ? `${results.length} hasil untuk "${q}"` : `${results.length} produk`}
            </p>
            <label className="flex items-center gap-2 text-xs text-neutral-600">
              Urutkan
              <select value={sort} onChange={(e) => router.replace(searchHref(q, e.target.value as SearchSort))}
                className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm text-neutral-900">
                {sorts.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          </div>
          {results.length === 0 && hasQuery ? (
            <div className="grid gap-2 p-6 text-center text-sm text-neutral-600">
              <p>Tidak ada produk yang cocok dengan &quot;{q}&quot;.</p>
              <p>Coba kata yang lebih umum, periksa ejaan, atau <Link className="underline" href="/kategori">lihat semua kategori</Link>.</p>
            </div>
          ) : (
            <ProductGrid products={visible} />
          )}
          {visible.length < results.length && (
            <div className="grid justify-items-center gap-1 p-4">
              <p className="text-xs text-neutral-500">{visible.length} dari {results.length} produk</p>
              <Link scroll={false} href={searchHref(q, sort, page + 1)}
                className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium">
                Muat lebih banyak
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
