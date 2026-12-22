'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type DocumentData } from 'firebase/firestore';
import { BellRing, ChevronRight, HandCoins, PhoneCall, Warehouse } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { useCodSettings } from '@/lib/data/cod';
import { cleanPoint } from '@/lib/shipping/point';
import {
  AUTO_CALL_CHOICES, COD_GROUPS, FAST_GROUPS, ON_DEMAND, SERVICE_GROUPS, activeCodGroups, activeServices, courierOf, couriersOf,
  switchService, type ServiceGroup,
} from '@/lib/shipping/services';
import { ErrorNote, Loading } from '@/components/seller/SellerUi';
import { SwitchRow } from '@/components/seller/product/FormUi';

const settingsRef = doc(db, 'zarqa_settings', 'shipping');
const AUTO_CALL_FIELD = { instant: 'autoCallInstant', sameday: 'autoCallSameday' } as const;
const NEEDS_WAREHOUSE = 'Isi alamat gudang dulu, lalu pilih jasa kirim.';

export default function ShippingChannelsPage() {
  const { isOwner, loading } = useRole();
  const cod = useCodSettings();
  const [data, setData] = useState<DocumentData | null>();
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!isOwner) return;
    return onSnapshot(settingsRef, (snap) => { setData(snap.data() ?? null); setFailed(false); }, () => setFailed(true));
  }, [isOwner]);

  if (loading) return <Loading />;
  if (!isOwner) return <p className="text-sm text-neutral-700">Pengaturan jasa kirim hanya untuk owner.</p>;
  if (failed) return <ErrorNote onRetry={() => window.location.reload()}>Pengaturan belum dapat dimuat.</ErrorNote>;
  if (data === undefined) return <Loading>Memuat jasa kirim…</Loading>;

  const services = activeServices(data ?? undefined);
  const codGroups = activeCodGroups(data ?? undefined);
  const point = cleanPoint({ latitude: data?.originLatitude, longitude: data?.originLongitude });
  const fastOn = SERVICE_GROUPS.some((group) => FAST_GROUPS.includes(group.id) && group.services.some((service) => services.includes(service.id)));
  const paused = data?.fastPaused === true;

  // The snapshot listener shows the change at once and takes it back if saving fails.
  async function save(patch: Record<string, unknown>) {
    setNotice('');
    try {
      await updateDoc(settingsRef, { ...patch, updatedAt: serverTimestamp() });
    } catch {
      setNotice('Perubahan belum tersimpan. Coba lagi.');
    }
  }

  async function switchCod(enabled: boolean) {
    setNotice('');
    try {
      await setDoc(doc(db, 'zarqa_settings', 'cod'), { ...cod, enabled, updatedAt: serverTimestamp() });
    } catch {
      setNotice('Perubahan COD belum tersimpan. Coba lagi.');
    }
  }

  function toggle(id: string, on: boolean) {
    if (!data) return setNotice(NEEDS_WAREHOUSE);
    if (on && ON_DEMAND.includes(courierOf(id)) && !point) return setNotice('Kurir instan butuh titik lokasi gudang. Tambahkan di Alamat gudang.');
    const next = switchService(data, id, on);
    if (!next) return setNotice('Aktifkan paling sedikit satu jasa kirim.');
    void save(next);
  }

  function section(group: ServiceGroup) {
    const autoField = group.id === 'instant' || group.id === 'sameday' ? AUTO_CALL_FIELD[group.id] : null;
    const minutes = autoField ? Number(data?.[autoField] ?? 0) : 0;
    return (
      <section key={group.id} aria-label={group.title} className="rounded-xl bg-white pb-2">
        <div className="px-3 pb-1 pt-4">
          <h3 className="text-[15px] font-semibold text-neutral-900">{group.title}</h3>
          <p className="text-sm text-neutral-600">{group.detail}</p>
        </div>
        <div className="divide-y divide-neutral-100">
          {group.services.map((service) => (
            <SwitchRow key={service.id} title={service.name} detail={service.note} checked={services.includes(service.id)} onChange={(on) => toggle(service.id, on)} />
          ))}
        </div>
        {cod?.enabled && COD_GROUPS.includes(group.id) && (
          <div className="border-t border-neutral-100">
            <SwitchRow icon={<HandCoins size={20} />} title={`COD untuk ${group.title}`} checked={codGroups.includes(group.id)}
              onChange={(on) => (data ? void save({ codGroups: COD_GROUPS.filter((id) => (id === group.id ? on : codGroups.includes(id))) }) : setNotice(NEEDS_WAREHOUSE))} />
          </div>
        )}
        {autoField && (
          <div className="border-t border-neutral-100">
            <SwitchRow icon={<PhoneCall size={20} />} title="Panggil driver otomatis" checked={minutes > 0}
              onChange={(on) => (data ? void save({ [autoField]: on ? 30 : 0 }) : setNotice(NEEDS_WAREHOUSE))} />
            {minutes > 0 && (
              <div className="grid gap-2 px-3 pb-2">
                <label className="flex items-center justify-between gap-3 text-sm text-neutral-800">Panggil setelah
                  <select value={minutes} onChange={(event) => void save({ [autoField]: Number(event.target.value) })} className="min-h-10 rounded-md border border-neutral-300 bg-white px-2 text-sm">
                    {AUTO_CALL_CHOICES.map((choice) => <option key={choice} value={choice}>{choice} menit</option>)}
                  </select></label>
                <p className="text-xs text-neutral-600">Dihitung sejak pembayaran masuk, dicek setiap 5 menit. Ongkirnya dipotong dari saldo Biteship. Pesanan Pre-Order tetap dipanggil manual.</p>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-3">
      <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Jasa kirim</h1>
      <p className="-mx-3 -mt-3 flex items-center gap-2.5 bg-amber-50 px-3 py-3 text-sm text-neutral-900 lg:mx-0 lg:mt-0 lg:rounded-xl">
        <BellRing size={20} className="shrink-0 text-amber-700" aria-hidden="true" />Aktifkan jasa kirim yang mau kamu tawarkan ke pembeli.
      </p>
      <Link href="/seller/settings/warehouse" className="flex min-h-14 items-center gap-3 rounded-xl bg-white px-3 py-3">
        <Warehouse size={20} className="shrink-0 text-accent" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm"><span className="block font-medium text-neutral-900">Alamat gudang</span>
          <span className="block truncate text-xs text-neutral-600">{data ? data.originAreaLabel || data.originAddress : 'Belum diisi. Isi dulu sebelum memilih jasa kirim.'}</span>
          {data && !point && <span className="block text-xs text-neutral-600">Titik lokasi belum ada, jadi kurir instan belum bisa dipakai.</span>}</span>
        <ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
      </Link>
      {data && (
        <p className="px-1 text-xs text-neutral-600">
          {couriersOf(services).length} perusahaan kurir aktif. Jumlah yang bisa dipakai mengikuti paket Biteship kamu: Starter 3, Grow 10, Scale 20. Kurir yang tidak melayani alamat pembeli tidak muncul di checkout.
        </p>
      )}

      <h2 className="px-1 pt-2 text-base font-semibold text-neutral-900">Pengiriman cepat</h2>
      {fastOn && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-[15px]">
          <p className="flex items-center gap-2 text-neutral-900"><span aria-hidden="true" className={`size-2.5 rounded-full ${paused ? 'bg-neutral-400' : 'bg-accent'}`} />{paused ? 'Dijeda' : 'Aktif'}</p>
          <button type="button" onClick={() => void save({ fastPaused: !paused })} className="min-h-10 rounded-md border border-neutral-300 px-4 text-neutral-900">{paused ? 'Terima lagi' : 'Jeda pesanan instan'}</button>
        </div>
      )}
      {SERVICE_GROUPS.filter((group) => FAST_GROUPS.includes(group.id)).map(section)}

      <h2 className="px-1 pt-2 text-base font-semibold text-neutral-900">Pengiriman standar</h2>
      {cod && (
        <section aria-label="Bayar di Tempat" className="rounded-xl bg-white pb-3">
          <SwitchRow icon={<HandCoins size={20} />} title="Bayar di Tempat (COD)" detail={cod.enabled ? 'Muncul di checkout kalau kurir melayaninya untuk alamat pembeli.' : 'Mati. Pastikan COD sudah aktif di akun Biteship sebelum menyalakan.'} checked={cod.enabled} onChange={(on) => void switchCod(on)} />
          <Link href="/seller/settings/cod" className="px-3 text-sm text-accent underline">Batas nilai dan biaya COD</Link>
        </section>
      )}
      {SERVICE_GROUPS.filter((group) => !FAST_GROUPS.includes(group.id)).map(section)}
      {notice && (
        <p role="alert" className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg bg-neutral-900 px-4 py-3 text-sm text-white lg:bottom-6">
          <span>{notice}</span><button type="button" onClick={() => setNotice('')} className="shrink-0 font-semibold underline">Tutup</button>
        </p>
      )}
    </div>
  );
}
