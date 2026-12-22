'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { doc, setDoc } from 'firebase/firestore';
import { ArrowLeft, ChevronRight, Coins, Store, Ticket, Trash2 } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useCart } from '@/lib/data/cart';
import { useActiveVouchers, calcVoucherDiscount, isShippingVoucher } from '@/lib/data/vouchers';
import { useLoyaltySettings, usePointBalance } from '@/lib/data/loyalty';
import { CartItemRow } from '@/components/customer/CartItemRow';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatRupiah } from '@/lib/format';
import { bestVoucher, checkoutHref, lineKey } from '@/lib/cart/bar';
import { scopeLabel, voucherBase } from '@/lib/vouchers/scope';
import type { Voucher } from '@/lib/types/voucher';

function VoucherSheet({ open, onOpenChange, vouchers, baseOf, selected, onSelect }: {
  open: boolean; onOpenChange: (open: boolean) => void; vouchers: Voucher[]; baseOf: (voucher: Voucher) => number;
  selected: string | null; onSelect: (code: string | null) => void;
}) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Voucher ZARQA">
      <div className="space-y-2">
        {vouchers.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">Belum ada voucher tersedia.</p>}
        {vouchers.map(voucher => {
          const base = baseOf(voucher);
          const eligible = base > 0 && base >= voucher.minSpend;
          const active = selected === voucher.code;
          return (
            <button key={voucher.code} type="button" disabled={!eligible}
              onClick={() => { onSelect(active ? null : voucher.code); onOpenChange(false); }}
              className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left text-sm ${active ? 'border-accent bg-accent-soft' : 'border-neutral-200'} ${eligible ? '' : 'opacity-50'}`}>
              <Ticket size={20} className="shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-neutral-900">
                  {voucher.discountType === 'percentage' ? `Diskon ${voucher.discountValue}%` : `Diskon ${formatRupiah(voucher.discountValue)}`}
                  {voucher.maxDiscount ? ` s/d ${formatRupiah(voucher.maxDiscount)}` : ''}
                </span>
                <span className="block text-xs text-neutral-500">
                  Min. belanja {formatRupiah(voucher.minSpend)} · Kode {voucher.code}
                </span>
                {scopeLabel(voucher) && <span className="block text-xs text-neutral-700">{scopeLabel(voucher)}</span>}
                {!eligible && <span className="block text-xs text-neutral-500">{base > 0 ? `Belanja ${formatRupiah(voucher.minSpend - base)} lagi untuk memakai` : 'Tidak ada barang yang memenuhi syarat'}</span>}
              </span>
              <span className={`h-4 w-4 shrink-0 rounded-full border ${active ? 'border-4 border-accent' : 'border-neutral-400'}`} aria-hidden />
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}

/** Shopee-style cart: store card, variation change, voucher and points bar, edit mode. */
export default function CartPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { items, selectedItems, selectedSubtotal, loading, loadError, retryLoad,
    setSelected, toggleSelectAll, adjustQuantity, removeItems, changeVariant } = useCart();
  const { vouchers: activeVouchers } = useActiveVouchers();
  const vouchers = useMemo(() => activeVouchers.filter(v => !isShippingVoucher(v)), [activeVouchers]);
  const freeShipping = activeVouchers.some(isShippingVoucher);
  const loyalty = useLoyaltySettings();
  const balance = usePointBalance(user?.uid);
  const [saveError, setSaveError] = useState(false);
  const [pendingChanges, setPendingChanges] = useState(0);
  const [editing, setEditing] = useState(false);
  const [stocks, setStocks] = useState<Record<string, number>>({});
  const [voucherChoice, setVoucherChoice] = useState<string | null | undefined>(undefined);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [usePoints, setUsePoints] = useState(false);

  const baseOf = (candidate: Voucher) => voucherBase(candidate, selectedItems);
  const best = bestVoucher(vouchers, baseOf);
  // Like Shopee, the best voucher is applied until the buyer picks another or none.
  const voucherCode = voucherChoice === undefined ? best?.code ?? null : voucherChoice;
  const voucher = vouchers.find(v => v.code === voucherCode && baseOf(v) > 0 && baseOf(v) >= v.minSpend) ?? null;
  const voucherDiscount = voucher ? calcVoucherDiscount(voucher, baseOf(voucher)) : 0;
  const pointsEnabled = !!loyalty?.enabled && (balance ?? 0) > 0;

  async function changeCart(write: () => Promise<void>) {
    setSaveError(false);
    setPendingChanges(count => count + 1);
    try {
      await write();
    } catch {
      setSaveError(true);
    } finally {
      setPendingChanges(count => count - 1);
    }
  }

  if (!authLoading && !user) {
    return (
      <p className="p-6 text-center text-sm text-neutral-500">
        <Link href="/login" className="font-semibold text-neutral-900 underline">Masuk</Link> untuk melihat keranjang Anda.
      </p>
    );
  }
  if (loadError) {
    return <p role="alert" className="p-6 text-center">Keranjang belum bisa dimuat. <button className="underline" onClick={retryLoad}>Coba lagi</button></p>;
  }
  if (loading) return <p role="status" className="p-6 text-center">Memuat keranjang…</p>;

  const unavailable = items.filter(item => stocks[lineKey(item)] === 0);
  const allSelected = items.length > 0 && items.every((i) => i.selected);

  async function moveToFavorites() {
    const uid = user?.uid;
    if (!uid) return;
    await changeCart(async () => {
      await Promise.all([...new Set(selectedItems.map(i => i.productId))].map(productId =>
        setDoc(doc(db, 'users', uid, 'wishlist', productId), { productId, createdAt: Date.now() })));
      await removeItems(selectedItems);
    });
  }

  return (
    <div className="min-h-full bg-neutral-100 pb-48">
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-white px-4 py-3 shadow-sm">
        <button type="button" aria-label="Kembali" onClick={() => router.back()} className="text-accent"><ArrowLeft size={22} aria-hidden /></button>
        <h1 className="flex-1 text-lg font-semibold text-neutral-900">Keranjang Saya <span className="text-sm font-normal text-neutral-500">({items.length})</span></h1>
        {items.length > 0 && (
          <button type="button" onClick={() => setEditing(value => !value)} className="text-sm text-neutral-700">{editing ? 'Selesai' : 'Ubah'}</button>
        )}
      </header>

      {pendingChanges > 0 && <p role="status" className="px-4 pt-2 text-sm text-neutral-600">Menyimpan perubahan…</p>}
      {saveError && <p role="alert" className="px-4 pt-2 text-sm text-neutral-800">Perubahan belum tersimpan. Coba lagi.</p>}

      {items.length === 0 ? (
        <div className="space-y-3 p-10 text-center">
          <p className="text-sm text-neutral-500">Keranjang belanjamu masih kosong.</p>
          <Link href="/" className="inline-block rounded-md bg-accent px-6 py-2.5 text-sm font-semibold text-white">Belanja Sekarang</Link>
        </div>
      ) : (
        <>
          {unavailable.length > 0 && (
            <div className="mx-3 mt-3 flex items-center gap-3 rounded-lg bg-white px-4 py-3 text-sm">
              <Trash2 size={18} className="text-accent" aria-hidden />
              <span className="flex-1 text-neutral-800">{unavailable.length} produk sedang tidak tersedia. Hapus yang tidak kamu perlukan.</span>
              <button type="button" onClick={() => changeCart(() => removeItems(unavailable))}
                className="rounded border border-accent px-3 py-1 text-accent">Hapus</button>
            </div>
          )}

          <section aria-label="ZARQA" className="mx-3 mt-3 overflow-hidden rounded-xl bg-white">
            <div className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3">
              <input type="checkbox" aria-label="Pilih semua produk toko" checked={allSelected}
                onChange={e => { const selected = e.target.checked; void changeCart(() => toggleSelectAll(selected)); }}
                className="h-5 w-5 accent-[var(--accent)]" />
              <Store size={18} className="text-neutral-700" aria-hidden />
              <span className="flex-1 font-semibold text-neutral-900">ZARQA Official</span>
            </div>
            <div className="divide-y divide-neutral-100">
              {items.map((item) => (
                <CartItemRow
                  key={lineKey(item)}
                  item={item}
                  onToggle={selected => changeCart(() => setSelected(item, selected))}
                  onQtyChange={(delta, max) => changeCart(() => adjustQuantity(item, delta, max))}
                  onChangeVariant={choice => changeCart(() => changeVariant(item, choice))}
                  onStock={stock => setStocks(prev => prev[lineKey(item)] === stock ? prev : { ...prev, [lineKey(item)]: stock })}
                />
              ))}
            </div>
            <button type="button" onClick={() => setVoucherOpen(true)} className="flex w-full items-center gap-3 border-t border-neutral-100 px-4 py-3 text-left text-sm">
              <Ticket size={18} className="text-accent" aria-hidden />
              <span className="flex-1 text-neutral-800">
                {voucher ? `Voucher ${voucher.code} dipakai` : best ? `Tersedia Voucher Diskon s/d ${formatRupiah(calcVoucherDiscount(best, baseOf(best)))}` : 'Pakai voucher ZARQA'}
              </span>
              <ChevronRight size={16} className="text-neutral-400" aria-hidden />
            </button>
            {freeShipping && <p className="border-t border-neutral-100 px-4 py-3 text-xs text-neutral-600">Voucher gratis ongkir bisa digabung dan dipakai di checkout.</p>}
          </section>
        </>
      )}

      {items.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto w-full max-w-3xl border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)]">
          {!editing && (
            <>
              <button type="button" onClick={() => setVoucherOpen(true)} className="flex w-full items-center gap-3 border-b border-neutral-100 px-4 py-2.5 text-left text-sm">
                <Ticket size={18} className="text-accent" aria-hidden />
                <span className="flex-1 text-neutral-900">Voucher</span>
                {voucher ? <span className="rounded border border-accent px-1.5 text-xs text-accent">-{formatRupiah(voucherDiscount)}</span>
                  : <span className="text-xs text-neutral-500">Pilih voucher</span>}
                <ChevronRight size={16} className="text-neutral-400" aria-hidden />
              </button>
              <label className="flex items-center gap-3 border-b border-neutral-100 px-4 py-2.5 text-sm">
                <Coins size={18} className="text-accent" aria-hidden />
                <span className="flex-1 text-neutral-900">
                  {pointsEnabled ? `Tukarkan ${(balance ?? 0).toLocaleString('id-ID')} Poin ZARQA` : 'Poin ZARQA tidak cukup'}
                </span>
                <input type="checkbox" role="switch" checked={pointsEnabled && usePoints} disabled={!pointsEnabled}
                  onChange={e => setUsePoints(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              </label>
            </>
          )}
          <div className="flex items-center gap-3 py-2 pl-4">
            <label className="flex items-center gap-2 text-sm text-neutral-800">
              <input type="checkbox" checked={allSelected}
                onChange={e => { const selected = e.target.checked; void changeCart(() => toggleSelectAll(selected)); }}
                className="h-5 w-5 accent-[var(--accent)]" />
              Semua
            </label>
            {editing ? (
              <div className="ml-auto flex gap-2 pr-3">
                <button type="button" disabled={selectedItems.length === 0} onClick={moveToFavorites}
                  className="rounded border border-accent px-3 py-2 text-sm text-accent disabled:opacity-40">Pindahkan ke Favorit</button>
                <button type="button" disabled={selectedItems.length === 0} onClick={() => changeCart(() => removeItems(selectedItems))}
                  className="rounded border border-red-600 px-4 py-2 text-sm text-red-600 disabled:opacity-40">Hapus</button>
              </div>
            ) : (
              <>
                <div className="ml-auto text-right">
                  <p className="text-base font-semibold text-accent">{formatRupiah(selectedSubtotal - voucherDiscount)}</p>
                  {voucherDiscount > 0 && <p className="text-xs text-accent">Hemat {formatRupiah(voucherDiscount)}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => router.push(checkoutHref(voucher?.code ?? null, pointsEnabled && usePoints))}
                  disabled={selectedItems.length === 0 || pendingChanges > 0}
                  className="h-12 min-w-[128px] bg-accent px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Checkout ({selectedItems.length})
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <VoucherSheet open={voucherOpen} onOpenChange={setVoucherOpen} vouchers={vouchers} baseOf={baseOf}
        selected={voucher?.code ?? null} onSelect={setVoucherChoice} />
    </div>
  );
}
