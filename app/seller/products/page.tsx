'use client';

import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDownUp, ChevronRight, FileSpreadsheet, Filter, X } from 'lucide-react';
import type { Product } from '@/lib/types/product';
import { useRole } from '@/lib/auth/useRole';
import { useStockThreshold } from '@/lib/data/stock';
import { PRODUCTS_READ, setProductActive, toggleTopPick, useSellerProducts, useTopPicks } from '@/lib/data/sellerProducts';
import { PRODUCT_CHIPS, PRODUCT_SORTS, PRODUCT_TABS, bestSellers, productHint, selectProducts, tabOf, type ProductChip, type ProductSort, type ProductTab } from '@/lib/seller/productList';
import { DEFAULT_LOW_STOCK } from '@/lib/seller/lowStock';
import { ProductListCard } from '@/components/seller/product/ProductListCard';
import { EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { cn } from '@/lib/cn';

const SHOWN = 30;
const sheetRow = 'flex min-h-12 w-full items-center justify-between border-b border-neutral-100 text-left text-sm text-neutral-900 last:border-b-0 disabled:opacity-40';

function ProductList() {
  const router = useRouter();
  const params = useSearchParams();
  const { isOwner, hasRole } = useRole();
  const { products, full, error, reload, patch } = useSellerProducts();
  const picks = useTopPicks();
  const threshold = useStockThreshold() ?? DEFAULT_LOW_STOCK;
  const [nowMs] = useState(() => Date.now());
  const [tab, setTab] = useState<ProductTab>('live');
  const [chip, setChip] = useState<ProductChip | null>(null);
  const [sort, setSort] = useState<ProductSort>('newest');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(SHOWN);
  const [sheet, setSheet] = useState<'sort' | 'filter' | null>(null);
  const [more, setMore] = useState<Product | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const searching = params.has('cari');

  const rows = useMemo(() => selectProducts(products ?? [], { tab, chip, sort, category, search }, threshold, nowMs), [products, tab, chip, sort, category, search, threshold, nowMs]);
  const best = useMemo(() => bestSellers(products ?? []), [products]);
  const categories = useMemo(() => [...new Set((products ?? []).map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')), [products]);

  function pickTab(next: ProductTab) { setTab(next); setShown(SHOWN); }

  async function run(id: string, work: () => Promise<string>) {
    setBusy(id);
    setNote(null);
    try {
      setNote({ ok: true, text: await work() });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error && err.message.startsWith('Top Picks') ? err.message : 'Perubahan belum tersimpan. Coba lagi.' });
    } finally {
      setBusy('');
    }
  }

  const toggleActive = (product: Product) => run(product.id, async () => {
    setMore(null);
    await setProductActive(product.id, !product.isActive);
    patch(product.id, { isActive: !product.isActive, publishAt: undefined });
    return product.isActive ? 'Produk diarsipkan dan tidak tampil di toko.' : 'Produk tampil lagi di toko.';
  });

  return (
    <div className="-m-3 pb-24 lg:mx-auto lg:my-0 lg:max-w-3xl">
      <h1 className="sr-only">Produk saya</h1>
      <div className="sticky top-14 z-10 bg-white">
        {searching && (
          <div className="flex items-center gap-2 px-3 pt-3">
            <input autoFocus type="search" value={search} onChange={(e) => { setSearch(e.target.value); setShown(SHOWN); }} placeholder="Cari nama atau SKU" aria-label="Cari produk"
              className="min-h-10 min-w-0 flex-1 rounded-lg bg-neutral-100 px-3 text-base text-neutral-900" />
            <button type="button" aria-label="Tutup pencarian" onClick={() => { setSearch(''); router.replace('/seller/products'); }} className="p-2 text-neutral-700"><X size={20} aria-hidden="true" /></button>
          </div>
        )}
        <div role="tablist" aria-label="Status produk" className="flex border-b border-neutral-200">
          {PRODUCT_TABS.map(({ id, label }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => pickTab(id)}
              className={cn('flex-1 border-b-2 py-2.5 text-center text-sm', tab === id ? 'border-accent text-accent' : 'border-transparent text-neutral-900')}>
              {label}<span className="block text-xs">({products ? products.filter((p) => tabOf(p) === id).length : '–'})</span>
            </button>
          ))}
        </div>
        <div className="flex items-center border-b border-neutral-200">
          <div role="group" aria-label="Saring cepat" className="flex min-w-0 flex-1 gap-2 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
            {PRODUCT_CHIPS.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={chip === id} onClick={() => { setChip(chip === id ? null : id); setShown(SHOWN); }}
                className={cn('min-h-9 shrink-0 rounded-md px-3 text-sm', chip === id ? 'bg-accent-soft font-medium text-accent' : 'bg-neutral-100 text-neutral-800')}>{label}</button>
            ))}
          </div>
          <div className="flex shrink-0 border-l border-neutral-200 px-1 text-accent">
            <button type="button" aria-label="Urutkan" onClick={() => setSheet('sort')} className="p-2.5"><ArrowDownUp size={19} aria-hidden="true" /></button>
            <button type="button" aria-label={category ? `Saring kategori, aktif: ${category}` : 'Saring kategori'} onClick={() => setSheet('filter')} className="relative p-2.5">
              <Filter size={19} aria-hidden="true" />{category && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-600" />}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 p-2.5">
        {note && <p role={note.ok ? 'status' : 'alert'} className={cn('rounded-lg px-3 py-2 text-sm', note.ok ? 'bg-accent-soft text-neutral-900' : 'bg-red-50 text-red-800')}>{note.text}</p>}
        {error && <ErrorNote onRetry={reload}>Daftar produk belum dapat dimuat.</ErrorNote>}
        {!products && !error && <Loading>Memuat produk…</Loading>}
        {products && rows.length === 0 && (
          <EmptyState title={chip || category || search ? 'Tidak ada produk yang cocok' : 'Belum ada produk di sini'}>
            {(chip || category || search) && <button type="button" className="text-accent underline" onClick={() => { setChip(null); setCategory(''); setSearch(''); }}>Hapus saringan</button>}
          </EmptyState>
        )}
        {rows.slice(0, shown).map((product) => (
          <ProductListCard key={product.id} product={product} nowMs={nowMs} busy={busy === product.id} picked={Boolean(picks?.productIds.includes(product.id))}
            canFlash={isOwner} hint={productHint(product, best, threshold, isOwner)} onMore={() => setMore(product)}
            onPick={picks && hasRole('catalog_manager', 'marketing') ? () => run(product.id, async () => (await toggleTopPick(picks, product.id)
              ? 'Masuk Top Picks dan tampil di setiap halaman produk.' : 'Dilepas dari Top Picks.')) : undefined} />
        ))}
        {rows.length > shown && <button type="button" onClick={() => setShown(shown + SHOWN)} className="min-h-11 rounded-xl bg-white text-sm text-accent">Tampilkan lebih banyak ({rows.length - shown})</button>}
        {full && <p className="px-1 text-xs text-neutral-600">Menampilkan {PRODUCTS_READ} produk terbaru.</p>}
        {isOwner && (
          <Link href="/seller/products/import" className="flex min-h-12 items-center gap-3 rounded-xl bg-white px-3 text-sm text-neutral-900">
            <FileSpreadsheet size={19} className="text-accent" aria-hidden="true" /><span className="flex-1">Impor dan ekspor massal</span><ChevronRight size={17} className="text-neutral-400" aria-hidden="true" />
          </Link>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 rounded-t-xl lg:bottom-0 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgb(0_0_0/0.06)]">
        <Link href="/seller/products/new" className="mx-auto flex min-h-12 max-w-3xl items-center justify-center rounded-lg bg-accent text-base font-medium text-white">Tambah Produk Baru</Link>
      </div>

      <BottomSheet open={sheet === 'sort'} onOpenChange={(open) => setSheet(open ? 'sort' : null)} title="Urutkan">
        {PRODUCT_SORTS.map(({ id, label }) => <button key={id} type="button" aria-pressed={sort === id} onClick={() => { setSort(id); setSheet(null); }} className={cn(sheetRow, sort === id && 'font-medium text-accent')}>{label}</button>)}
      </BottomSheet>
      <BottomSheet open={sheet === 'filter'} onOpenChange={(open) => setSheet(open ? 'filter' : null)} title="Kategori">
        {['', ...categories].map((name) => <button key={name} type="button" aria-pressed={category === name} onClick={() => { setCategory(name); setShown(SHOWN); setSheet(null); }} className={cn(sheetRow, category === name && 'font-medium text-accent')}>{name || 'Semua kategori'}</button>)}
      </BottomSheet>
      <BottomSheet open={more !== null} onOpenChange={(open) => { if (!open) setMore(null); }} title={more?.name ?? 'Produk'}>
        {more && (
          <>
            {more.isActive && <Link href={`/product/${encodeURIComponent(more.id)}`} target="_blank" className={sheetRow}>Lihat di toko</Link>}
            <Link href={`/seller/products/${encodeURIComponent(more.id)}/edit?bagian=variasi`} className={sheetRow}>Variasi, harga, dan stok</Link>
            <Link href={`/seller/products/${encodeURIComponent(more.id)}/edit?bagian=preorder`} className={sheetRow}>Atur Pre-Order</Link>
            <Link href={`/seller/products/${encodeURIComponent(more.id)}/edit?bagian=riwayat`} className={sheetRow}>Riwayat stok</Link>
            <button type="button" disabled={busy === more.id} onClick={() => void toggleActive(more)} className={sheetRow}>{more.isActive ? 'Arsipkan produk' : more.publishAt ? 'Tampilkan sekarang' : 'Tampilkan lagi di toko'}</button>
          </>
        )}
      </BottomSheet>
    </div>
  );
}

export default function SellerProductsPage() {
  return <Suspense fallback={<Loading>Memuat produk…</Loading>}><ProductList /></Suspense>;
}
