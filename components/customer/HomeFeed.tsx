'use client';

import { useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { FEED_TABS, feedProducts, type FeedTab } from '@/lib/storefront/homeView';
import type { Product } from '@/lib/types/product';

const STEP = 12;

export function HomeFeed({ products }: { products: Product[] }) {
  const [tab, setTab] = useState<FeedTab>('rekomendasi');
  const [shown, setShown] = useState(STEP);
  const rows = feedProducts(products, tab);
  const more = 'mx-auto block w-fit rounded border border-accent bg-white px-10 py-2.5 text-sm font-medium text-accent';

  return (
    <section aria-label="Rekomendasi produk">
      <div role="tablist" aria-label="Urutan produk" className="sticky top-[61px] z-10 flex border-b border-neutral-200 bg-white">
        {FEED_TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setShown(STEP); }}
            className={cn('flex-1 border-b-2 py-3 text-sm', tab === t.id ? 'border-accent font-semibold text-accent' : 'border-transparent text-neutral-700')}>{t.label}</button>
        ))}
      </div>
      <ProductGrid products={rows.slice(0, shown)} />
      {rows.length > shown ? <button type="button" onClick={() => setShown(shown + STEP)} className={more}>Lihat lainnya</button>
        : <Link href="/search" className={more}>Lihat semua produk</Link>}
    </section>
  );
}
