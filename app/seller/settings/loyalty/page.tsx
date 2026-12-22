'use client';

import { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { useLoyaltySettings } from '@/lib/data/loyalty';
import { formatRupiah } from '@/lib/format';
import { LOYALTY_LIMITS, validateLoyaltySettings, type LoyaltySettings } from '@/lib/loyalty/points';

const FIELDS: Array<{ key: keyof typeof LOYALTY_LIMITS; label: string }> = [
  { key: 'earnPer', label: 'Belanja (Rp) untuk 1 poin' },
  { key: 'pointValue', label: 'Nilai 1 poin (Rp)' },
  { key: 'maxRedeemPercent', label: 'Maksimal pemakaian (% harga barang)' },
  { key: 'expiryMonths', label: 'Hangus setelah tidak aktif (bulan)' },
];

export default function LoyaltySettingsPage() {
  const { isOwner, loading } = useRole();
  const saved = useLoyaltySettings();
  const [edited, setDraft] = useState<LoyaltySettings | null>(null);
  const draft = edited ?? saved;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (loading || !draft) return <p role="status">Memuat…</p>;
  if (!isOwner) return <p className="text-sm text-neutral-700">Pengaturan poin hanya untuk owner.</p>;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const problem = validateLoyaltySettings(draft);
    if (problem) return setMessage({ ok: false, text: problem });
    setBusy(true);
    setMessage(null);
    try {
      await setDoc(doc(db, 'zarqa_settings', 'loyalty'), { ...draft, updatedAt: serverTimestamp() });
      setMessage({ ok: true, text: draft.enabled ? 'Tersimpan. Poin aktif untuk pesanan yang selesai mulai sekarang.' : 'Tersimpan. Program poin nonaktif.' });
    } catch {
      setMessage({ ok: false, text: 'Pengaturan belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  const example = 200_000;
  return (
    <form onSubmit={save} className="mx-auto grid grid-cols-1 max-w-xl gap-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Poin loyalitas</h1>
        <p className="text-sm text-neutral-600">Pembeli mendapat poin saat pesanan selesai dan memakainya sebagai potongan di checkout. Poin yang dipakai pada pesanan yang batal dikembalikan.</p>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium text-neutral-900">
        <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} /> Aktifkan program poin
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map(({ key, label }) => (
          <label key={key} className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">{label}</span>
            <input type="number" step="1" min={LOYALTY_LIMITS[key][0]} max={LOYALTY_LIMITS[key][1]} value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })} className="rounded-md border border-neutral-300 p-2" /></label>
        ))}
      </div>
      <p className="rounded-md bg-neutral-50 p-3 text-xs text-neutral-700">
        Contoh: belanja {formatRupiah(example)} memberi {Math.floor(example / Math.max(1, draft.earnPer)).toLocaleString('id-ID')} poin
        (senilai {formatRupiah(Math.floor(example / Math.max(1, draft.earnPer)) * draft.pointValue)}, atau {((draft.pointValue / Math.max(1, draft.earnPer)) * 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}% kembali).
      </p>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="justify-self-start rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Simpan</button>
    </form>
  );
}
