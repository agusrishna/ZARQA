'use client';

import { useState, type FormEvent } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { useCodSettings } from '@/lib/data/cod';
import { COD_LIMITS, validCodSettings, type CodSettings } from '@/lib/payment/cod';

// scale turns the stored whole number into what the owner types (25 per mille is 2.5 percent).
const FIELDS = [
  { key: 'maxTotal', scale: 1, label: 'Maksimal nilai pesanan (Rp)', hint: 'Termasuk ongkir. Batas dari Biteship Rp15.000.000.' },
  { key: 'feePermille', scale: 10, label: 'Biaya penanganan dibayar pembeli (%)', hint: 'Ditambahkan ke total pesanan COD. Isi 0 kalau toko yang menanggung biaya COD dari kurir.' },
  { key: 'blockAfter', scale: 1, label: 'Jeda COD setelah paket tidak diterima (kali)', hint: 'Pembeli yang paket COD-nya kembali sebanyak ini tidak bisa memakai COD dulu. Isi 0 untuk mematikan.' },
  { key: 'blockDays', scale: 1, label: 'Lama jeda (hari)', hint: 'Dihitung dari setiap paket yang kembali.' },
] as const;

export default function CodSettingsPage() {
  const { isOwner, loading } = useRole();
  const saved = useCodSettings();
  const [edited, setEdited] = useState<CodSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const draft = edited ?? saved;
  if (loading || !draft) return <p role="status">Memuat…</p>;
  if (!isOwner) return <p className="text-sm text-neutral-700">Pengaturan COD hanya untuk owner.</p>;

  const change = (patch: Partial<CodSettings>) => { setEdited({ ...draft, ...patch }); setMessage(null); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    if (!validCodSettings(draft)) return setMessage({ ok: false, text: 'Isi angka sesuai batasnya.' });
    setBusy(true);
    setMessage(null);
    try {
      await setDoc(doc(db, 'zarqa_settings', 'cod'), { ...draft, updatedAt: serverTimestamp() });
      setMessage({ ok: true, text: draft.enabled ? 'Tersimpan. COD tampil di checkout.' : 'Tersimpan. COD tidak ditawarkan.' });
    } catch {
      setMessage({ ok: false, text: 'Pengaturan belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mx-auto grid max-w-xl grid-cols-1 gap-4 rounded-xl bg-white p-4 text-sm">
      <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Bayar di Tempat (COD)</h1>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={draft.enabled} onChange={(event) => change({ enabled: event.target.checked })} className="mt-0.5 size-5 accent-[var(--accent)]" />
        <span><span className="font-medium text-neutral-900">Terima pesanan COD</span>
          <span className="block text-xs text-neutral-600">Muncul hanya untuk ekspedisi yang ditandai melayani COD oleh Biteship. Pastikan COD sudah aktif di akun Biteship kamu sebelum menyalakan ini.</span></span>
      </label>
      {FIELDS.map(({ key, scale, label, hint }) => (
        <label key={key} className="grid gap-1"><span className="font-medium text-neutral-900">{label}</span>
          <input type="number" inputMode="decimal" required step={1 / scale} min={COD_LIMITS[key][0] / scale} max={COD_LIMITS[key][1] / scale} value={draft[key] / scale}
            onChange={(event) => change({ [key]: Math.round(Number(event.target.value) * scale) })} className="min-h-11 rounded-md border border-neutral-300 px-3" />
          <span className="text-xs text-neutral-600">{hint}</span></label>
      ))}
      <p className="rounded-md bg-neutral-100 px-3 py-2 text-xs text-neutral-700">Uang COD dikumpulkan kurir dan dicairkan oleh Biteship, bukan Midtrans. Pesanan masuk hitungan penjualan setelah paket diterima pembeli.</p>
      {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-accent' : 'text-red-700'}>{message.text}</p>}
      <button type="submit" disabled={busy} className="min-h-11 justify-self-start rounded-md bg-accent px-6 font-semibold text-white disabled:opacity-40">Simpan</button>
    </form>
  );
}
