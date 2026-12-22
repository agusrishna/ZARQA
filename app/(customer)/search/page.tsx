'use client';

import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { SearchBar } from '@/components/customer/SearchBar';
import { CatalogToolbar } from '@/components/customer/CatalogToolbar';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  SEARCH_PAGE_SIZE, parseSearchPage, parseSearchSort, searchProducts, type SearchSort,
} from '@/lib/product/search';
import {
  NO_FILTERS, activeFilterCount, catalogHref, facetOptions, matchesFilters, parseFilters, type CatalogFilters,
} from '@/lib/product/filters';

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
  const query = params.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(query)), [query]);
  const { data: products, isLoading, isError } = useActiveProductsQuery();

  // Facets come from the query's matches before filtering, so a choice never hides the others.
  const matches = useMemo(() => (products ? searchProducts(products, q, sort) : []), [products, q, sort]);
  const facets = useMemo(() => facetOptions(matches), [matches]);
  const results = useMemo(() => matches.filter((p) => matchesFilters(p, filters)), [matches, filters]);
  const visible = results.slice(0, page * SEARCH_PAGE_SIZE);
  const filtered = activeFilterCount(filters) > 0;
  const go = (next: CatalogFilters, nextSort: SearchSort = sort) =>
    router.replace(catalogHref('/search', next, nextSort, 1, q), { scroll: false });

  return (
    <div className="min-h-dvh bg-neutral-100 pb-4">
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
          {matches.length > 0 && (
            <CatalogToolbar sort={sort} onSort={(next) => go(filters, next)} showRelevance={hasQuery} count={results.length}
              filters={filters} sizes={facets.sizes} colors={facets.colors} priceRange={facets.priceRange} onChange={(next) => go(next)} />
          )}
          <p className="px-3 pt-3 text-xs text-neutral-600" aria-live="polite">
            {hasQuery ? `${results.length} hasil untuk "${q}"` : `${results.length} produk`}
            {filtered && ` dari ${matches.length}`}
          </p>
          {results.length === 0 && filtered ? (
            <div className="grid gap-2 p-6 text-center text-sm text-neutral-600">
              <p>Tidak ada produk yang cocok dengan filter ini.</p>
              <p><button type="button" className="underline" onClick={() => go(NO_FILTERS)}>Hapus semua filter</button></p>
            </div>
          ) : results.length === 0 && hasQuery ? (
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
              <Link scroll={false} href={catalogHref('/search', filters, sort, page + 1, q)}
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
