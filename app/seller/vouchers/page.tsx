'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Voucher } from '@/lib/types/voucher';
import { formatRupiah } from '@/lib/format';

const emptyForm = {
  code: '',
  discountType: 'percentage' as 'percentage' | 'fixed',
  discountValue: 0,
  minSpend: 0,
  maxDiscount: 0,
  expiresAt: '',
};

function toggledFields(voucher: Voucher) {
  return { isActive: !voucher.isActive, updatedAt: Date.now() };
}

export default function SellerVouchersPage() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'vouchers'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => setVouchers(snap.docs.map((d) => d.data() as Voucher)));
  }, []);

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
    setSaving(true);
    setError('');
    const now = Date.now();
    try {
      await setDoc(doc(db, 'vouchers', code), {
        code,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minSpend: Number(form.minSpend),
        ...(form.maxDiscount ? { maxDiscount: Number(form.maxDiscount) } : {}),
        isActive: true,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      });
      setForm(emptyForm);
    } catch {
      setError('Voucher gagal disimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(voucher: Voucher) {
    try {
      await updateDoc(doc(db, 'vouchers', voucher.code), toggledFields(voucher));
    } catch {
      setError('Status voucher gagal diubah. Coba lagi.');
    }
  }

  async function handleDelete(code: string) {
    try {
      await deleteDoc(doc(db, 'vouchers', code));
    } catch {
      setError('Voucher gagal dihapus. Periksa izin akun.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-3 text-lg font-semibold text-neutral-900">Voucher</h1>
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={handleSubmit} className="grid max-w-xl grid-cols-2 gap-2">
          <input required placeholder="Kode Voucher" className="col-span-2 rounded-md border border-neutral-300 p-2 text-sm" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <select className="rounded-md border border-neutral-300 p-2 text-sm" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'percentage' | 'fixed' })}>
            <option value="percentage">Persentase (%)</option>
            <option value="fixed">Nominal (Rp)</option>
          </select>
          <input required type="number" min="1" max={form.discountType === 'percentage' ? 100 : undefined} step="1" placeholder="Nilai Diskon" className="rounded-md border border-neutral-300 p-2 text-sm" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })} />
          <input type="number" min="0" step="1" placeholder="Min. Belanja" className="rounded-md border border-neutral-300 p-2 text-sm" value={form.minSpend} onChange={(e) => setForm({ ...form, minSpend: Number(e.target.value) })} />
          <input type="number" min="0" step="1" placeholder="Maks. Diskon (opsional)" className="rounded-md border border-neutral-300 p-2 text-sm" value={form.maxDiscount} onChange={(e) => setForm({ ...form, maxDiscount: Number(e.target.value) })} />
          <input required type="date" className="col-span-2 rounded-md border border-neutral-300 p-2 text-sm" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
          <p className="col-span-2 text-xs text-neutral-500">Berlaku sampai 23.59 WIB pada tanggal yang dipilih.</p>
          <button type="submit" disabled={saving} className="col-span-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {saving ? 'Menyimpan...' : 'Simpan Voucher'}
          </button>
        </form>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="p-3">Kode</th>
              <th className="p-3">Diskon</th>
              <th className="p-3">Min. Belanja</th>
              <th className="p-3">Kedaluwarsa</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {vouchers.map((v) => (
              <tr key={v.code} className="border-t border-neutral-100">
                <td className="p-3 font-semibold">{v.code}</td>
                <td className="p-3">{v.discountType === 'percentage' ? `${v.discountValue}%` : formatRupiah(v.discountValue)}</td>
                <td className="p-3">{formatRupiah(v.minSpend)}</td>
                <td className="p-3">{new Date(v.expiresAt).toLocaleDateString('id-ID')}</td>
                <td className="p-3">{v.isActive ? 'Aktif' : 'Nonaktif'}</td>
                <td className="p-3 space-x-2">
                  <button onClick={() => toggleActive(v)} className="text-xs underline">
                    {v.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button onClick={() => handleDelete(v.code)} className="text-xs text-red-600 underline">
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
