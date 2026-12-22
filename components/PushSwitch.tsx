'use client';

import { useState, useSyncExternalStore } from 'react';
import { isDeviceOn, readSupport, turnOffDevice, turnOnDevice } from '@/lib/push/device';
import type { PushAudience } from '@/lib/push/support';

const DETAIL: Record<PushAudience, string> = {
  buyer: 'Kabar pesanan, chat, dan promo yang kamu setujui muncul walau ZARQA sedang ditutup.',
  staff: 'Pesanan baru, chat, retur, dan masalah pengiriman muncul walau ZARQA sedang ditutup.',
};
const noChanges = () => () => undefined;

/** Turns phone notices on for this device only. */
export function PushSwitch({ uid, audience }: { uid: string; audience: PushAudience }) {
  // Only the browser knows; the server renders nothing.
  const support = useSyncExternalStore(noChanges, readSupport, () => null);
  const initial = useSyncExternalStore(noChanges, () => isDeviceOn(uid, audience), () => false);
  const [changed, setChanged] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!support) return null;
  const on = changed ?? initial;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (on) { await turnOffDevice(audience); setChanged(false); }
      else if (await turnOnDevice(uid, audience)) setChanged(true);
      else setError('Izin notifikasi belum diberikan.');
    } catch {
      setError(on ? 'Belum bisa dimatikan. Coba lagi.' : 'Belum bisa dinyalakan. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Notifikasi di perangkat ini" className="rounded-lg border border-neutral-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div><p className="font-medium text-neutral-900">Notifikasi di perangkat ini</p><p className="text-xs text-neutral-600">{DETAIL[audience]}</p></div>
        {support === 'ready' && (
          <button type="button" role="switch" aria-checked={on} aria-label="Notifikasi di perangkat ini" disabled={busy} onClick={() => void toggle()}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-accent' : 'bg-neutral-300'}`}>
            <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
          </button>
        )}
      </div>
      {support === 'install' && <p className="mt-2 text-xs text-neutral-700">Di iPhone atau iPad: buka halaman ini di Safari, ketuk Bagikan, pilih Tambah ke Layar Utama, lalu buka ZARQA dari ikonnya dan masuk lagi. Sakelarnya muncul di sana.</p>}
      {support === 'denied' && <p className="mt-2 text-xs text-neutral-700">Notifikasi diblokir. Izinkan notifikasi untuk situs ini di pengaturan browser, lalu muat ulang halaman.</p>}
      {support === 'unsupported' && <p className="mt-2 text-xs text-neutral-700">Browser ini belum mendukung notifikasi. Coba Chrome atau Safari versi terbaru.</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </section>
  );
}
