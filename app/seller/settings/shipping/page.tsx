'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { AreaPicker, type SelectedArea } from '@/components/customer/AreaPicker';
import {
  COURIERS, DEFAULT_COURIERS, orderedCouriers, validateShippingSettings, type ShippingSettingsDraft,
} from '@/lib/seller/shippingSettings';

const EMPTY_AREA: SelectedArea = { district_id: '', province: '', city: '', district: '', postalCode: '' };
const settingsRef = doc(db, 'zarqa_settings', 'shipping');

function areaLabel(area: SelectedArea) {
  return [area.district, area.city, area.province, area.postalCode].filter(Boolean).join(', ').slice(0, 160);
}

export default function ShippingSettingsPage() {
  const { isOwner } = useRole();
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<ShippingSettingsDraft>({
    originName: '', originPhone: '', originAddress: '', originAreaId: '', originAreaLabel: '', couriers: DEFAULT_COURIERS,
  });
  const [area, setArea] = useState<SelectedArea>(EMPTY_AREA);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getDoc(settingsRef).then((snap) => {
      const data = snap.data();
      if (data) {
        setSaved(true);
        setDraft({
          originName: String(data.originName ?? ''), originPhone: String(data.originPhone ?? ''),
          originAddress: String(data.originAddress ?? ''), originAreaId: String(data.originAreaId ?? ''),
          originAreaLabel: String(data.originAreaLabel ?? ''),
          couriers: Array.isArray(data.couriers) ? data.couriers : DEFAULT_COURIERS,
        });
      }
      setLoaded(true);
    }).catch(() => { setMessage({ ok: false, text: 'Pengaturan belum dapat dimuat.' }); setLoaded(true); });
  }, []);

  if (!isOwner) return <p className="text-sm text-neutral-700">Pengaturan pengiriman hanya untuk owner.</p>;
  if (!loaded) return <p role="status" className="text-sm text-neutral-500">Memuat pengaturan…</p>;

  const set = (patch: Partial<ShippingSettingsDraft>) => setDraft((d) => ({ ...d, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const next = { ...draft, couriers: orderedCouriers(draft.couriers) };
    const problem = validateShippingSettings(next);
    if (problem) return setMessage({ ok: false, text: problem });
    setBusy(true);
    setMessage(null);
    try {
      await setDoc(settingsRef, {
        originName: next.originName.trim(), originPhone: next.originPhone.trim(), originAddress: next.originAddress.trim(),
        originAreaId: next.originAreaId, originAreaLabel: next.originAreaLabel, couriers: next.couriers,
        updatedAt: serverTimestamp(),
      });
      setSaved(true);
      setMessage({ ok: true, text: 'Tersimpan. Ongkir dan pickup memakai pengaturan ini dalam 1 menit.' });
    } catch {
      setMessage({ ok: false, text: 'Pengaturan belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mx-auto grid grid-cols-1 max-w-xl gap-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Gudang dan kurir</h1>
        <p className="text-sm text-neutral-600">
          Alamat asal untuk ongkir dan pickup kurir, serta kurir yang ditawarkan di checkout.
          {!saved && ' Belum disimpan: sistem masih memakai konfigurasi server.'}
        </p>
      </div>
      <fieldset className="grid gap-2 rounded-lg border border-neutral-200 bg-white p-3">
        <legend className="px-1 text-sm font-semibold text-neutral-900">Gudang asal</legend>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Nama kontak</span>
          <input value={draft.originName} maxLength={80} onChange={(e) => set({ originName: e.target.value })} className="rounded-md border border-neutral-300 p-2" /></label>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Telepon</span>
          <input value={draft.originPhone} inputMode="tel" maxLength={20} onChange={(e) => set({ originPhone: e.target.value })} className="rounded-md border border-neutral-300 p-2" /></label>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Alamat lengkap</span>
          <textarea value={draft.originAddress} maxLength={300} rows={3} onChange={(e) => set({ originAddress: e.target.value })} className="rounded-md border border-neutral-300 p-2" /></label>
        <div className="grid gap-1 text-sm">
          <span className="text-xs text-neutral-600">Area (kecamatan)</span>
          {draft.originAreaLabel && <span className="text-neutral-800">Sekarang: {draft.originAreaLabel}</span>}
          <AreaPicker value={area} onSelect={(next) => { setArea(next); set({ originAreaId: next.district_id, originAreaLabel: areaLabel(next) }); }} />
        </div>
      </fieldset>
      <fieldset className="grid gap-2 rounded-lg border border-neutral-200 bg-white p-3">
        <legend className="px-1 text-sm font-semibold text-neutral-900">Kurir aktif</legend>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {COURIERS.map((c) => (
            <label key={c.code} className="flex items-center gap-2">
              <input type="checkbox" checked={draft.couriers.includes(c.code)}
                onChange={(e) => set({ couriers: e.target.checked ? [...draft.couriers, c.code] : draft.couriers.filter((x) => x !== c.code) })} />
              {c.name}
            </label>
          ))}
        </div>
        <p className="text-xs text-neutral-500">Kurir yang tidak dilayani di area pembeli tidak muncul walau aktif.</p>
      </fieldset>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="justify-self-start rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Simpan pengaturan</button>
    </form>
  );
}
