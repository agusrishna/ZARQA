'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight, Star, Zap } from 'lucide-react';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { DEAL_TABS, dealItem, hematBlock, soldLabel, tabItems, type DealItem } from '@/lib/deals/sections';
import { formatRupiah } from '@/lib/format';
import { formatCountdown } from '@/lib/payment/channels';

function productHref(item: DealItem) {
  return `/product/${encodeURIComponent(item.product.id)}`;
}

function DiscountBadge({ pct }: { pct: number | null }) {
  if (!pct) return null;
  return <span className="absolute right-0 top-0 rounded-bl-md bg-highlight px-1.5 py-0.5 text-xs font-bold text-neutral-900">-{pct}%</span>;
}

function HematCard({ item }: { item: DealItem }) {
  return (
    <Link href={productHref(item)} className="overflow-hidden rounded-lg bg-white">
      <span className="relative block aspect-square bg-neutral-100">
        {item.product.images[0] && <Image src={item.product.images[0]} alt={item.product.name} fill sizes="33vw" className="object-cover" />}
        <DiscountBadge pct={item.discountPct} />
      </span>
      <span className="block px-2 pt-1.5 text-xs text-neutral-800 line-clamp-1">{item.product.name}</span>
      <span className="block px-2 pb-2 text-sm font-semibold text-accent">{formatRupiah(item.price)}</span>
    </Link>
  );
}

function DealRow({ item }: { item: DealItem }) {
  const { product } = item;
  return (
    <div className="flex gap-3 bg-white p-3">
      <Link href={productHref(item)} aria-label={product.name} className="relative h-28 w-28 shrink-0 overflow-hidden rounded-md bg-neutral-100">
        {product.images[0] && <Image src={product.images[0]} alt={product.name} fill sizes="112px" className="object-cover" />}
        <DiscountBadge pct={item.discountPct} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link href={productHref(item)} className="line-clamp-2 text-sm text-neutral-900">
          {item.flashEndsAtMs !== undefined && <span className="mr-1 rounded bg-accent px-1 text-[10px] font-bold text-white">Flash Sale</span>}
          {product.name}
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
          {product.ratingAvg ? (
            <span className="flex items-center gap-0.5 rounded border border-amber-300 bg-amber-50 px-1 text-amber-800">
              <Star size={11} className="fill-amber-400 text-amber-400" aria-hidden /> {product.ratingAvg.toFixed(1)}
            </span>
          ) : null}
          {product.soldCount > 0 && <span>{soldLabel(product.soldCount)} terjual</span>}
        </div>
        {item.strike && <p className="text-xs text-accent">Hemat {formatRupiah(item.strike - item.price)}</p>}
        <div className="mt-auto flex items-end justify-between gap-2">
          <p className="min-w-0">
            <span className="text-base font-semibold text-accent">{formatRupiah(item.price)}</span>
            {item.strike && <span className="ml-1 text-xs text-neutral-400 line-through">{formatRupiah(item.strike)}</span>}
          </p>
          <Link href={productHref(item)} className="shrink-0 rounded-md bg-accent px-4 py-1.5 text-sm font-semibold text-white">Beli</Link>
        </div>
      </div>
    </div>
  );
}

/** Shopee-style Deals tab: a timed "ZARQA Hemat" block, then deal lists by tab. */
export default function DealsPage() {
  const { data, isLoading, isError, refetch } = useActiveProductsQuery();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [tab, setTab] = useState('rekomendasi');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Prices and flash windows are re-read once a minute; the countdown ticks every second.
  const minute = Math.floor(nowMs / 60000);
  const items = useMemo(() => (data ?? []).map(product => dealItem(product, minute * 60000)), [data, minute]);
  const hemat = useMemo(() => hematBlock(items), [items]);
  const categories = useMemo(() => [...new Set(items.map(item => item.product.category).filter(Boolean))].sort(), [items]);
  const rows = useMemo(() => tabItems(items, tab), [items, tab]);
  const left = hemat.endsAtMs ? Math.max(0, Math.floor((hemat.endsAtMs - nowMs) / 1000)) : null;

  return (
    <div className="min-h-full bg-neutral-100">
      <section aria-label="ZARQA Deals" className="bg-accent px-4 pb-4 pt-5 text-white [background-image:linear-gradient(160deg,rgba(255,255,255,.12),transparent_55%)]">
        <h1 className="text-center text-3xl font-extrabold tracking-tight drop-shadow">ZARQA DEALS</h1>

        <div className="mt-4 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-lg font-bold">
            <Zap size={18} className="fill-highlight text-highlight" aria-hidden />
            {hemat.kind === 'flash' ? 'Flash Sale' : 'ZARQA Hemat'}
          </h2>
          {left !== null && left > 0 && (
            <span className="flex items-center gap-1 text-sm">
              Sisa <span className="rounded bg-white px-1.5 font-mono font-bold text-accent">{formatCountdown(left).replaceAll(':', ' : ')}</span>
              <ChevronRight size={16} aria-hidden />
            </span>
          )}
        </div>
        {isLoading ? (
          <div className="mt-3 grid grid-cols-3 gap-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-lg bg-white/30" />)}</div>
        ) : hemat.items.length === 0 ? (
          <p className="mt-3 text-sm opacity-90">Belum ada promo saat ini. Cek lagi nanti, ya.</p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2">{hemat.items.map(item => <HematCard key={item.product.id} item={item} />)}</div>
        )}
      </section>

      <div role="tablist" aria-label="Kategori deals" className="sticky top-[57px] z-10 flex gap-5 overflow-x-auto rounded-t-2xl bg-white px-4 pt-3">
        {[...DEAL_TABS.map(t => ({ id: t.id as string, label: t.label })), ...categories.map(c => ({ id: `cat:${c}`, label: c[0].toUpperCase() + c.slice(1) }))].map(option => (
          <button key={option.id} type="button" role="tab" aria-selected={tab === option.id} onClick={() => setTab(option.id)}
            className={`shrink-0 border-b-2 pb-2 text-sm font-semibold ${tab === option.id ? 'border-accent text-accent' : 'border-transparent text-neutral-600'}`}>
            {option.label}
          </button>
        ))}
      </div>

      {isError ? (
        <p role="alert" className="bg-white p-6 text-center text-sm">Deals belum bisa dimuat. <button className="underline" onClick={() => refetch()}>Coba lagi</button></p>
      ) : isLoading ? (
        <p role="status" className="bg-white p-6 text-center text-sm text-neutral-500">Memuat deals…</p>
      ) : rows.length === 0 ? (
        <p className="bg-white p-6 text-center text-sm text-neutral-500">Belum ada produk di sini.</p>
      ) : (
        <div role="tabpanel" className="divide-y divide-neutral-100">{rows.map(item => <DealRow key={item.product.id} item={item} />)}</div>
      )}
    </div>
  );
}
