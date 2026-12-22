'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight, Zap } from 'lucide-react';
import { formatRupiah } from '@/lib/format';
import { formatCountdown } from '@/lib/payment/channels';
import { priceTag } from '@/lib/product/flashSale';
import { flashItems } from '@/lib/storefront/homeView';
import type { Product } from '@/lib/types/product';

export function FlashSaleStrip({ products, serverNow }: { products: Product[]; serverNow: number }) {
  // Starts from the server's clock so the first render matches, then ticks.
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const items = flashItems(products, now);
  if (!items.length) return null;
  const left = Math.max(0, Math.floor((items[0].endsAtMs - now) / 1000));

  return (
    <section aria-label="Flash Sale" className="bg-white py-3">
      <div className="flex items-center justify-between gap-2 px-3 sm:px-8">
        <h2 className="flex items-center gap-1 text-base font-extrabold text-accent"><Zap size={18} className="fill-accent" aria-hidden="true" />FLASH SALE</h2>
        <span role="timer" aria-label="Sisa waktu flash sale" className="mr-auto flex gap-1 pl-2 font-mono text-xs font-bold text-white">
          {formatCountdown(left).split(':').map((part, index) => <span key={index} className="rounded bg-neutral-900 px-1 py-0.5">{part}</span>)}
        </span>
        <Link href="/deals" className="flex items-center text-sm text-neutral-600">Lihat semua<ChevronRight size={16} aria-hidden="true" /></Link>
      </div>
      <ul className="mt-3 flex gap-2 overflow-x-auto px-3 sm:px-8">
        {items.slice(0, 12).map(({ product, price, sold, quota }) => {
          const { discountPct } = priceTag(product, now);
          return (
            <li key={product.id} className="w-28 shrink-0 sm:w-40">
              <Link href={`/product/${encodeURIComponent(product.id)}`} className="block">
                <span className="relative block aspect-square overflow-hidden rounded bg-neutral-100">
                  {product.images[0] && <Image src={product.images[0]} alt={product.name} fill sizes="160px" className="object-cover" />}
                  {discountPct && <span className="absolute right-0 top-0 rounded-bl bg-highlight px-1 text-xs font-bold text-neutral-900">-{discountPct}%</span>}
                </span>
                <span className="mt-1.5 block text-center text-sm font-semibold text-accent">{formatRupiah(price)}</span>
                <span className="relative mt-1 block h-4 overflow-hidden rounded-full bg-highlight/50 text-center text-[10px] font-semibold leading-4 text-neutral-900">
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-highlight" style={{ width: `${Math.min(100, (sold / quota) * 100)}%` }} />
                  <span className="relative">{sold > 0 ? `${sold} terjual` : 'Baru mulai'}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
