'use client';

import { useEffect, useState } from 'react';
import { deleteDoc, doc, updateDoc, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Voucher, VoucherScope } from '@/lib/types/voucher';
import { formatRupiah } from '@/lib/format';
import { useRole } from '@/lib/auth/useRole';
import { createVoucher, loadVoucherPage, VOUCHER_PAGE_SIZE, VoucherCodeExistsError } from '@/lib/data/voucher-admin';
import { useProductMargins } from '@/lib/data/productMargins';
import { voucherRisk } from '@/lib/seller/voucherMargin';
import { VoucherMarginCheck } from '@/components/seller/VoucherMarginCheck';
import { VoucherScopePicker } from '@/components/seller/promo/VoucherScopePicker';
import { SCOPE_MAX, scopeLabel } from '@/lib/vouchers/scope';

const emptyForm = {
  code: '',
  kind: 'goods' as 'goods' | 'shipping',
  discountType: 'percentage' as 'percentage' | 'fixed',
  discountValue: 0,
  minSpend: 0,
  maxDiscount: 0,
  usageLimit: 0,
  expiresAt: '',
  // null: the whole shop. A list limits the voucher to products or variants.
  scope: null as VoucherScope[] | null,
};

function toggledFields(voucher: Voucher) {
  return { isActive: !voucher.isActive, updatedAt: Date.now() };
}

export default function SellerVouchersPage() {
  const { isOwner, hasRole } = useRole();
  const canReviewMargin = hasRole('marketing');
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [form, setForm] = useState(emptyForm);
  const margins = useProductMargins(canReviewMargin);
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageStarts, setPageStarts] = useState<Array<QueryDocumentSnapshot | null>>([null]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const pageStart = pageStarts[pageIndex];

  useEffect(() => {
    let active = true;
    loadVoucherPage(db, pageStart).then((page) => {
      if (!active) return;
      setVouchers(page.vouchers);
      setLastVisible(page.lastVisible);
      setHasNext(page.hasNext);
      setLoadError('');
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setLoadError('Daftar voucher belum dapat dimuat. Coba lagi.');
      setVouchers([]);
      setLastVisible(null);
      setHasNext(false);
      setLoading(false);
    });
    return () => { active = false; };
  }, [pageStart, refresh]);

  function goToPage(index: number, start?: QueryDocumentSnapshot) {
    if (start) setPageStarts((previous) => [...previous.slice(0, index), start]);
    setVouchers([]);
    setLastVisible(null);
    setHasNext(false);
    setLoading(true);
    setLoadError('');
    setPageIndex(index);
  }

  function reloadFirstPage() {
    setPageStarts([null]);
    setPageIndex(0);
    setRefresh((n) => n + 1);
  }

  // The acknowledgement holds only for the exact terms the owner saw.
  const terms = { discountType: form.discountType, discountValue: form.discountValue, minSpend: form.minSpend, maxDiscount: form.maxDiscount };
  const termsKey = JSON.stringify([terms, form.scope]);
  const counted = (scope?: VoucherScope[] | null) => (margins.products ?? []).filter((p) => !scope || scope.some((entry) => entry.productId === p.id));
  // A shipping voucher never lowers the goods price, so it has no HPP check.
  const risk = margins.products && form.kind === 'goods' ? voucherRisk(terms, counted(form.scope)) : { losses: [], missingCost: [] };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = form.code.trim().toUpperCase();
    const expiresAt = Date.parse(`${form.expiresAt}T23:59:59.999+07:00`);
    if (!code || code.includes('/') || !Number.isFinite(expiresAt) || expiresAt <= Date.now()
      || !Number.isSafeInteger(form.discountValue) || form.discountValue <= 0
      || (form.discountType === 'percentage' && form.discountValue > 100)
      || !Number.isSafeInteger(form.minSpend) || form.minSpend < 0
      || !Number.isSafeInteger(form.maxDiscount) || form.maxDiscount < 0) {
      setError('Periksa kode, nilai diskon, dan tanggal kedaluwarsa voucher.');
      return;
    }
    if (risk.losses.length > 0 && acknowledged !== termsKey) {
      setError('Voucher ini bisa membuat produk terjual di bawah HPP. Ubah syaratnya atau centang konfirmasi.');
      return;
    }
    if (!Number.isSafeInteger(form.usageLimit) || form.usageLimit < 0) {
      setError('Kuota voucher harus bilangan bulat positif atau kosong.');
      return;
    }
    if (form.scope && (form.scope.length < 1 || form.scope.length > SCOPE_MAX)) {
      setError(`Pilih 1 sampai ${SCOPE_MAX} produk untuk voucher ini, atau pilih Seluruh toko.`);
      return;
    }
    setSaving(true);
    setError('');
    const now = Date.now();
    try {
      await createVoucher(db, {
        code, ...(form.kind === 'shipping' ? { kind: form.kind } : {}), ...(form.scope ? { scope: form.scope } : {}), discountType: form.discountType,
        discountValue: Number(form.discountValue), minSpend: Number(form.minSpend),
        ...(form.maxDiscount ? { maxDiscount: Number(form.maxDiscount) } : {}),
        ...(form.usageLimit ? { usageLimit: Number(form.usageLimit) } : {}),
        isActive: true, expiresAt, createdAt: now, updatedAt: now,
      });
      setForm(emptyForm);
      setAcknowledged(null);
      reloadFirstPage();
    } catch (err) {
      setError(err instanceof VoucherCodeExistsError
        ? 'Kode voucher sudah dipakai. Pilih kode lain.'
        : 'Voucher gagal disimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(voucher: Voucher) {
    try {
      await updateDoc(doc(db, 'vouchers', voucher.code), toggledFields(voucher));
      setRefresh((n) => n + 1);
    } catch {
      setError('Status voucher gagal diubah. Coba lagi.');
    }
  }

  async function handleDelete(code: string) {
    try {
      await deleteDoc(doc(db, 'vouchers', code));
      reloadFirstPage();
    } catch {
      setError('Voucher gagal dihapus. Periksa izin akun.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-3 text-lg font-semibold text-neutral-900 max-lg:sr-only">Voucher</h1>
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={handleSubmit} className="grid max-w-xl grid-cols-2 gap-2">
          <input required placeholder="Kode Voucher" className="col-span-2 rounded-md border border-neutral-300 p-2 text-sm" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <select aria-label="Jenis voucher" className="col-span-2 rounded-md border border-neutral-300 p-2 text-sm" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'goods' | 'shipping' })}>
            <option value="goods">Potongan harga barang</option>
            <option value="shipping">Gratis ongkir / potongan ongkir</option>
          </select>
          <VoucherScopePicker scope={form.scope} onChange={(scope) => setForm((current) => ({ ...current, scope }))} />
          <select aria-label="Bentuk potongan" className="self-end rounded-md border border-neutral-300 p-2 text-sm" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'percentage' | 'fixed' })}>
            <option value="percentage">Persentase (%)</option>
            <option value="fixed">Nominal (Rp)</option>
          </select>
          <label className="grid min-w-0 content-end gap-1 text-xs text-neutral-700">{form.discountType === 'percentage' ? 'Potongan (%)' : 'Potongan (Rp)'}
            <input required type="number" min="1" max={form.discountType === 'percentage' ? 100 : undefined} step="1" className="w-full min-w-0 rounded-md border border-neutral-300 p-2 text-sm" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })} /></label>
          <label className="grid min-w-0 content-end gap-1 text-xs text-neutral-700">Minimal belanja (Rp)
            <input type="number" min="0" step="1" className="w-full min-w-0 rounded-md border border-neutral-300 p-2 text-sm" value={form.minSpend} onChange={(e) => setForm({ ...form, minSpend: Number(e.target.value) })} /></label>
          <label className="grid min-w-0 content-end gap-1 text-xs text-neutral-700">Maksimal potongan (Rp), 0 = tanpa batas
            <input type="number" min="0" step="1" className="w-full min-w-0 rounded-md border border-neutral-300 p-2 text-sm" value={form.maxDiscount} onChange={(e) => setForm({ ...form, maxDiscount: Number(e.target.value) })} /></label>
          <label className="col-span-2 grid min-w-0 content-end gap-1 text-xs text-neutral-700">Kuota pemakaian, 0 = tanpa batas
            <input type="number" min="0" step="1" className="w-full min-w-0 rounded-md border border-neutral-300 p-2 text-sm" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: Number(e.target.value) })} /></label>
          <label className="col-span-2 grid min-w-0 content-end gap-1 text-xs text-neutral-700">Berlaku sampai
            <input required type="date" className="w-full min-w-0 rounded-md border border-neutral-300 p-2 text-sm" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label>
          <p className="col-span-2 text-xs text-neutral-500">Berlaku sampai 23.59 WIB pada tanggal yang dipilih.</p>
          {form.kind === 'shipping' && <p className="col-span-2 text-xs text-neutral-600">Untuk gratis ongkir penuh pilih Persentase dan isi 100. Pembeli bisa menggabungkan satu voucher ongkir dengan satu voucher barang. Potongannya ditanggung toko.</p>}
          {canReviewMargin && form.kind === 'goods' && form.discountValue > 0 && (
            <VoucherMarginCheck products={margins.products && counted(form.scope)} losses={risk.losses} missingCost={risk.missingCost} error={margins.error}
              acknowledged={acknowledged === termsKey} onAcknowledge={(value) => setAcknowledged(value ? termsKey : null)} />
          )}
          <button type="submit" disabled={saving} className="col-span-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {saving ? 'Menyimpan...' : 'Simpan Voucher'}
          </button>
        </form>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <p className="px-3 pt-3 text-xs text-neutral-600">Halaman {pageIndex + 1} · maksimal {VOUCHER_PAGE_SIZE} voucher per halaman</p>
        {loading && <p role="status" className="p-3 text-sm text-neutral-600">Memuat voucher…</p>}
        {loadError && <p role="alert" className="p-3 text-sm text-red-700">{loadError}</p>}
        {!loading && !loadError && vouchers.length === 0 && <p className="p-3 text-sm text-neutral-600">Belum ada voucher pada halaman ini.</p>}
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="p-3">Kode</th>
              <th className="p-3">Diskon</th>
              <th className="p-3">Min. Belanja</th>
              <th className="p-3">Kuota</th>
              <th className="p-3">Kedaluwarsa</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {vouchers.map((v) => (
              <tr key={v.code} className="border-t border-neutral-100">
                <td className="p-3 font-semibold">{v.code}<span className="block text-xs font-normal text-neutral-600">{scopeLabel(v) ?? 'Seluruh toko'}</span></td>
                <td className="p-3">{v.kind === 'shipping' ? 'Ongkir ' : ''}{v.discountType === 'percentage' ? `${v.discountValue}%` : formatRupiah(v.discountValue)}</td>
                <td className="p-3">{formatRupiah(v.minSpend)}</td>
                <td className="p-3">{v.usageLimit ? `${Math.max(0, v.usageLimit - (v.reservedCount ?? 0) - (v.redeemedCount ?? 0))} tersisa · ${v.redeemedCount ?? 0} terpakai · ${v.reservedCount ?? 0} dipesan` : 'Tanpa batas'}</td>
                <td className="p-3">{new Date(v.expiresAt).toLocaleDateString('id-ID')}</td>
                <td className="p-3">
                  {v.isActive ? 'Aktif' : 'Nonaktif'}
                  {margins.products && v.kind !== 'shipping' && voucherRisk(v, counted(v.scope)).losses.length > 0 && (
                    <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900" title="Bisa membuat produk terjual di bawah HPP">Bisa rugi</span>
                  )}
                </td>
                <td className="p-3 space-x-2">
                  <button onClick={() => toggleActive(v)} className="text-xs underline">
                    {v.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  {isOwner && (v.reservedCount ?? 0) + (v.redeemedCount ?? 0) === 0 && <button onClick={() => handleDelete(v.code)} className="text-xs text-red-600 underline">Hapus</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={() => { setLoading(true); setRefresh((n) => n + 1); }} disabled={loading} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Muat ulang</button>
        <button type="button" onClick={() => goToPage(pageIndex - 1)} disabled={loading || pageIndex === 0} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Sebelumnya</button>
        <button type="button" onClick={() => lastVisible && goToPage(pageIndex + 1, lastVisible)} disabled={loading || !hasNext || !lastVisible} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Berikutnya</button>
      </div>
    </div>
  );
}
