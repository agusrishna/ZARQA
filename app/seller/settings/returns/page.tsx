'use client';

import { useState, type FormEvent } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { useReturnSettings } from '@/lib/data/returns';
import { RETURN_LIMITS, validReturnSettings, type ReturnSettings } from '@/lib/returns/settings';

const FIELDS = [
  { key: 'days', label: 'Batas pengajuan retur (hari setelah paket tiba)', hint: 'Pesanan selesai otomatis setelah batas ini, kecuali ada retur yang masih berjalan.' },
  { key: 'autoApproveDays', label: 'Batas toko merespons (hari)', hint: 'Lewat batas ini pengajuan disetujui otomatis, dan barang retur yang sudah diterima dianggap sesuai. Isi 0 untuk mematikan.' },
] as const;

export default function ReturnSettingsPage() {
  const { isOwner, loading } = useRole();
  const saved = useReturnSettings();
  const [edited, setEdited] = useState<ReturnSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const draft = edited ?? saved;
  if (loading || !draft) return <p role="status">Memuat…</p>;
  if (!isOwner) return <p className="text-sm text-neutral-700">Pengaturan retur hanya untuk owner.</p>;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    if (!validReturnSettings(draft)) return setMessage({ ok: false, text: 'Isi angka sesuai batasnya.' });
    setBusy(true);
    setMessage(null);
    try {
      await setDoc(doc(db, 'zarqa_settings', 'returns'), { ...draft, updatedAt: serverTimestamp() });
      setMessage({ ok: true, text: 'Tersimpan.' });
    } catch {
      setMessage({ ok: false, text: 'Pengaturan belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mx-auto grid max-w-xl grid-cols-1 gap-4 rounded-xl bg-white p-4 text-sm">
      <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Retur dan refund</h1>
      {FIELDS.map(({ key, label, hint }) => (
        <label key={key} className="grid gap-1"><span className="font-medium text-neutral-900">{label}</span>
          <input type="number" step={1} min={RETURN_LIMITS[key][0]} max={RETURN_LIMITS[key][1]} required value={draft[key]}
            onChange={(event) => setEdited({ ...draft, [key]: Number(event.target.value) })} className="min-h-11 rounded-md border border-neutral-300 px-3" />
          <span className="text-xs text-neutral-600">{hint}</span></label>
      ))}
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={draft.autoRefund} onChange={(event) => setEdited({ ...draft, autoRefund: event.target.checked })} className="mt-0.5 size-5 accent-[var(--accent)]" />
        <span><span className="font-medium text-neutral-900">Kirim refund otomatis lewat Midtrans</span>
          <span className="block text-xs text-neutral-600">Berlaku untuk kartu, QRIS, GoPay, ShopeePay, dan e-wallet lain yang didukung. Virtual account dan minimarket tetap ditransfer ke rekening pembeli.</span></span>
      </label>
      {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-accent' : 'text-red-700'}>{message.text}</p>}
      <button type="submit" disabled={busy} className="min-h-11 justify-self-start rounded-md bg-accent px-6 font-semibold text-white disabled:opacity-40">Simpan</button>
    </form>
  );
}
