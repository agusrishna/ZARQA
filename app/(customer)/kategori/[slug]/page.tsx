'use client';

import Link from 'next/link';
import { Suspense, use, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useCatalogQuery } from '@/lib/data/useProducts';
import { slugify } from '@/lib/slug';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { CatalogToolbar } from '@/components/customer/CatalogToolbar';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  SEARCH_PAGE_SIZE, parseSearchPage, parseSearchSort, searchProducts, type SearchSort,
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

function CategoryPageInner({ slug }: { slug: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(query)), [query]);
  const sort = parseSearchSort(params.get('sort'), false);
  const page = parseSearchPage(params.get('page'));
  const { data: products, isLoading, isError } = useCatalogQuery();

  const inCategory = useMemo(() => (products ?? []).filter((p) => slugify(p.category) === slug), [products, slug]);
  const facets = useMemo(() => facetOptions(inCategory), [inCategory]);
  const subs = useMemo(() => [...new Set(inCategory.map((p) => p.subcategory ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')), [inCategory]);
  const results = useMemo(
    () => searchProducts(inCategory.filter((p) => matchesFilters(p, filters)), '', sort),
    [inCategory, filters, sort]
  );
  const visible = results.slice(0, page * SEARCH_PAGE_SIZE);
  const categoryName = inCategory[0]?.category ?? decodeURIComponent(slug);
  const go = (next: CatalogFilters, nextSort: SearchSort = sort) => router.replace(catalogHref(path, next, nextSort), { scroll: false });

  return (
    <div className="min-h-dvh bg-neutral-100 pb-4">
      <div className="flex items-center gap-3 bg-white px-3 py-3">
        <Link href="/kategori" aria-label="Kembali ke kategori" className="text-accent"><ArrowLeft size={22} aria-hidden="true" /></Link>
        <h1 className="text-lg font-semibold text-neutral-900">{categoryName}</h1>
      </div>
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
          {subs.length > 0 && (
            <div role="group" aria-label="Sub-kategori" className="flex gap-2 overflow-x-auto bg-white px-3 pb-2">
              {['', ...subs].map((name) => {
                const active = name ? filters.subs.includes(name) : filters.subs.length === 0;
                return <button key={name} type="button" aria-pressed={active} onClick={() => go({ ...filters, subs: name ? [name] : [] })}
                  className={`min-h-9 shrink-0 rounded-full border px-4 text-sm ${active ? 'border-accent bg-accent-soft text-accent' : 'border-neutral-200 text-neutral-700'}`}>{name || 'Semua'}</button>;
              })}
            </div>
          )}
          <CatalogToolbar sort={sort} onSort={(next) => go(filters, next)} showRelevance={false} count={results.length}
            filters={filters} sizes={facets.sizes} colors={facets.colors} priceRange={facets.priceRange} onChange={(next) => go(next)} />
          <p className="px-3 pt-3 text-xs text-neutral-600" aria-live="polite">{results.length} dari {inCategory.length} produk</p>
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
