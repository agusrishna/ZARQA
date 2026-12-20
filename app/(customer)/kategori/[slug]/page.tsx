'use client';

import Link from 'next/link';
import { Suspense, use, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { slugify } from '@/lib/slug';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { CatalogFilterPanel } from '@/components/customer/CatalogFilterPanel';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  SEARCH_PAGE_SIZE, SEARCH_SORTS, parseSearchPage, parseSearchSort, searchProducts, type SearchSort,
} from '@/lib/product/search';
import {
  NO_FILTERS, activeFilterCount, catalogHref, facetOptions, matchesFilters, parseFilters, type CatalogFilters,
} from '@/lib/product/filters';

export default function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <Suspense fallback={null}>
      <CategoryPageInner slug={slug} />
    </Suspense>
  );
}

const SORTS = SEARCH_SORTS.filter((option) => option.id !== 'relevance');

function CategoryPageInner({ slug }: { slug: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(query)), [query]);
  const sort = parseSearchSort(params.get('sort'), false);
  const page = parseSearchPage(params.get('page'));
  const { data: products, isLoading, isError } = useActiveProductsQuery();

  const inCategory = useMemo(() => (products ?? []).filter((p) => slugify(p.category) === slug), [products, slug]);
  const facets = useMemo(() => facetOptions(inCategory), [inCategory]);
  const results = useMemo(
    () => searchProducts(inCategory.filter((p) => matchesFilters(p, filters)), '', sort),
    [inCategory, filters, sort]
  );
  const visible = results.slice(0, page * SEARCH_PAGE_SIZE);
  const categoryName = inCategory[0]?.category ?? decodeURIComponent(slug);
  const go = (next: CatalogFilters, nextSort: SearchSort = sort) => router.replace(catalogHref(path, next, nextSort), { scroll: false });

  return (
    <div>
      <h1 className="px-4 pt-4 text-lg font-semibold text-neutral-900">{categoryName}</h1>
      {isLoading ? (
        <div role="status" aria-label="Memuat produk" className="grid grid-cols-2 gap-3 p-3 md:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square w-full" />
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="p-6 text-center text-red-700">Produk belum dapat dimuat. Coba lagi.</p>
      ) : inCategory.length === 0 ? (
        <div className="grid gap-2 p-6 text-center text-sm text-neutral-600">
          <p>Kategori ini belum punya produk.</p>
          <p><Link className="underline" href="/kategori">Lihat semua kategori</Link></p>
        </div>
      ) : (
        <>
          <CatalogFilterPanel filters={filters} sizes={facets.sizes} colors={facets.colors}
            priceRange={facets.priceRange} onChange={(next) => go(next)} />
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
            <p className="text-xs text-neutral-500" aria-live="polite">
              {results.length} dari {inCategory.length} produk
            </p>
            <label className="flex items-center gap-2 text-xs text-neutral-600">
              Urutkan
              <select value={sort} onChange={(e) => go(filters, e.target.value as SearchSort)}
                className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm text-neutral-900">
                {SORTS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          </div>
          {results.length === 0 ? (
            <div className="grid gap-2 p-6 text-center text-sm text-neutral-600">
              <p>Tidak ada produk yang cocok dengan filter ini.</p>
              {activeFilterCount(filters) > 0 && (
                <p><button type="button" className="underline" onClick={() => go(NO_FILTERS)}>Hapus semua filter</button></p>
              )}
            </div>
          ) : (
            <ProductGrid products={visible} />
          )}
          {visible.length < results.length && (
            <div className="grid justify-items-center gap-1 p-4">
              <p className="text-xs text-neutral-500">{visible.length} dari {results.length} produk</p>
              <Link scroll={false} href={catalogHref(path, filters, sort, page + 1)}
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
