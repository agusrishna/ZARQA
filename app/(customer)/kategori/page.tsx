'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useCatalogQuery } from '@/lib/data/useProducts';
import { cn } from '@/lib/cn';
import { formatRupiah } from '@/lib/format';
import { homeCategories } from '@/lib/storefront/homeView';
import { Skeleton } from '@/components/ui/Skeleton';

/** Two panes: categories on the left, the chosen category's products on the right. */
export default function CategoryListPage() {
  const { data: products, isLoading, isError, refetch } = useCatalogQuery();
  const [picked, setPicked] = useState<string>();
  const categories = homeCategories(products ?? []);
  const current = categories.find((c) => c.name === picked) ?? categories[0];
  const rows = (products ?? []).filter((p) => p.category === current?.name).sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0));

  if (isError) return <p role="alert" className="p-8 text-center text-sm text-neutral-700">Kategori belum dapat dimuat. <button type="button" className="underline" onClick={() => { void refetch(); }}>Coba lagi</button></p>;
  if (isLoading) return <div role="status" aria-label="Memuat kategori" className="grid grid-cols-3 gap-3 p-4">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="aspect-square w-full" />)}</div>;
  if (!current) return <p className="p-8 text-center text-sm text-neutral-600">Belum ada kategori.</p>;

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] items-stretch">
      <h1 className="sr-only">Kategori</h1>
      <div role="tablist" aria-label="Kategori" aria-orientation="vertical" className="w-24 shrink-0 bg-neutral-100 sm:w-48">
        {categories.map((category) => {
          const active = category.name === current.name;
          return (
            <button key={category.name} type="button" role="tab" aria-selected={active} onClick={() => setPicked(category.name)}
              className={cn('flex w-full flex-col items-center gap-1.5 border-l-4 px-1.5 py-3 text-center text-xs sm:flex-row sm:text-left sm:text-sm', active ? 'border-accent bg-white font-semibold text-accent' : 'border-transparent text-neutral-700')}>
              <span className="relative block size-10 shrink-0 overflow-hidden rounded-full bg-neutral-200">{category.image && <Image src={category.image} alt="" fill sizes="40px" className="object-cover" />}</span>
              <span className="w-full break-words">{category.name}</span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" aria-label={current.name} className="min-w-0 flex-1 p-3 sm:p-6">
        <Link href={current.href} className="flex items-center justify-between border-b border-neutral-100 pb-3 text-sm font-semibold text-neutral-900">
          {current.name}<span className="flex items-center text-xs font-normal text-accent">Lihat semua ({rows.length})<ChevronRight size={14} aria-hidden="true" /></span>
        </Link>
        {rows.some((p) => p.subcategory) && (
          <ul aria-label="Sub-kategori" className="mt-3 flex flex-wrap gap-2">
            {[...new Set(rows.map((p) => p.subcategory ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')).map((name) => (
              <li key={name}><Link href={`${current.href}?sub=${encodeURIComponent(name)}`} className="flex min-h-9 items-center rounded-full border border-neutral-200 px-3 text-xs text-neutral-800">{name}</Link></li>
            ))}
          </ul>
        )}
        <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 min-[420px]:grid-cols-3 lg:grid-cols-6">
          {rows.slice(0, 12).map((product) => (
            <li key={product.id}><Link href={`/product/${encodeURIComponent(product.id)}`} className="block text-center text-xs text-neutral-800">
              <span className="relative mb-1.5 block aspect-square overflow-hidden rounded bg-neutral-100">{product.images?.[0] && <Image src={product.images[0]} alt="" fill sizes="(max-width: 1024px) 33vw, 160px" className="object-cover" />}</span>
              <span className="line-clamp-2">{product.name}</span>
              <span className="font-semibold text-accent">{formatRupiah(product.price)}</span>
            </Link></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
