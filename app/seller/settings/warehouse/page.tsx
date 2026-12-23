'use client';

import { useEffect, useState } from 'react';
import { deleteField, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { AreaPicker, type SelectedArea } from '@/components/customer/AreaPicker';
import {
  DEFAULT_COURIERS, validateShippingSettings, type ShippingSettingsDraft,
} from '@/lib/seller/shippingSettings';
import { cleanPoint, type Point } from '@/lib/shipping/point';
import { PointPicker } from '@/components/ui/PointPicker';
import { ExtraWarehouses } from '@/components/seller/ExtraWarehouses';

const EMPTY_AREA: SelectedArea = { district_id: '', province: '', city: '', district: '', postalCode: '' };
const settingsRef = doc(db, 'zarqa_settings', 'shipping');

function areaLabel(area: SelectedArea) {
  return [area.district, area.city, area.province, area.postalCode].filter(Boolean).join(', ').slice(0, 160);
}

export default function WarehouseSettingsPage() {
  const { isOwner } = useRole();
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<ShippingSettingsDraft>({
    originName: '', originPhone: '', originAddress: '', originAreaId: '', originAreaLabel: '', couriers: DEFAULT_COURIERS,
  });
  const [point, setPoint] = useState<Point | null>(null);
  const [area, setArea] = useState<SelectedArea>(EMPTY_AREA);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getDoc(settingsRef).then((snap) => {
      const data = snap.data();
      if (data) {
        setSaved(true);
        setPoint(cleanPoint({ latitude: data.originLatitude, longitude: data.originLongitude }));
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

  if (!isOwner) return <p className="text-sm text-neutral-700">Alamat gudang hanya untuk owner.</p>;
  if (!loaded) return <p role="status" className="text-sm text-neutral-500">Memuat pengaturan…</p>;

  const set = (patch: Partial<ShippingSettingsDraft>) => setDraft((d) => ({ ...d, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const next = draft;
    const problem = validateShippingSettings(next);
    if (problem) return setMessage({ ok: false, text: problem });
    setBusy(true);
    setMessage(null);
    try {
      await setDoc(settingsRef, {
        originName: next.originName.trim(), originPhone: next.originPhone.trim(), originAddress: next.originAddress.trim(),
        originAreaId: next.originAreaId, originAreaLabel: next.originAreaLabel,
        // Courier choices live on the Jasa kirim page; only a first save sets the default ones.
        ...(saved ? {} : { couriers: DEFAULT_COURIERS }),
        originLatitude: point?.latitude ?? deleteField(), originLongitude: point?.longitude ?? deleteField(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      setSaved(true);
      setMessage({ ok: true, text: 'Tersimpan. Ongkir dan pickup memakai pengaturan ini dalam 1 menit.' });
    } catch {
      setMessage({ ok: false, text: 'Pengaturan belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
    <form onSubmit={save} className="mx-auto grid w-full grid-cols-1 max-w-xl gap-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Alamat gudang</h1>
        <p className="text-sm text-neutral-600">
          Alamat asal untuk ongkir dan pickup kurir.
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
        <PointPicker value={point} onChange={setPoint} allowPaste hint="Dipakai kurir instan seperti GoSend dan GrabExpress untuk menjemput paket. Ambil saat kamu berada di gudang." />
      </fieldset>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="justify-self-start rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Simpan pengaturan</button>
    </form>
    <ExtraWarehouses />
    </div>
  );
}
