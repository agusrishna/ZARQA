'use client';

import { useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { cleanPoint, mapsHref, parsePoint, type Point } from '@/lib/shipping/point';

/** Saves a coordinate from the device, or pasted from a map. Instant couriers need it. */
export function PointPicker({ value, onChange, hint, allowPaste }: {
  value: Point | null; onChange: (point: Point | null) => void; hint: string; allowPaste?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');

  function locate() {
    if (!navigator.geolocation) return setError('Perangkat ini tidak bisa membaca lokasi.');
    setBusy(true);
    setError('');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setBusy(false);
      // Six decimals is about ten centimetres, more than a driver needs.
      const point = cleanPoint({ latitude: Number(coords.latitude.toFixed(6)), longitude: Number(coords.longitude.toFixed(6)) });
      if (point) onChange(point); else setError('Lokasi ini di luar Indonesia.');
    }, (cause) => {
      setBusy(false);
      setError(cause.code === cause.PERMISSION_DENIED ? 'Izin lokasi ditolak. Izinkan lokasi di browser lalu coba lagi.' : 'Lokasi belum terbaca. Coba lagi.');
    }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
  }

  function paste() {
    const point = parsePoint(text);
    if (!point) return setError('Tempel koordinat seperti di Google Maps, misalnya -6.2443, 106.7835.');
    setError('');
    setText('');
    onChange(point);
  }

  return (
    <div className="grid gap-2 rounded-md border border-neutral-200 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium text-neutral-900"><MapPin size={16} className="shrink-0 text-accent" aria-hidden="true" />{value ? 'Titik lokasi tersimpan' : 'Titik lokasi (opsional)'}</p>
      <p className="text-xs text-neutral-600">{hint}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={locate} disabled={busy} className="flex min-h-10 items-center gap-1.5 rounded-md border border-accent px-3 font-medium text-accent disabled:opacity-50">
          <LocateFixed size={16} aria-hidden="true" />{busy ? 'Membaca lokasi…' : value ? 'Perbarui lokasi' : 'Pakai lokasi saya sekarang'}
        </button>
        {value && <a href={mapsHref(value)} target="_blank" rel="noreferrer" className="py-2 text-accent underline">Cek di peta</a>}
        {value && <button type="button" onClick={() => onChange(null)} className="py-2 text-neutral-600 underline">Hapus</button>}
      </div>
      {allowPaste && (
        <div className="flex gap-2">
          <input aria-label="Koordinat dari peta" value={text} onChange={(event) => setText(event.target.value)} placeholder="Atau tempel koordinat dari peta" className="min-h-10 min-w-0 flex-1 rounded-md border border-neutral-300 px-3" />
          <button type="button" onClick={paste} disabled={!text.trim()} className="min-h-10 rounded-md border border-neutral-300 px-3 font-medium disabled:opacity-40">Pakai</button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
