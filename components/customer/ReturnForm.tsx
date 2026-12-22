'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { ImagePlus, X } from 'lucide-react';
import { uploadReturnPhoto } from '@/lib/data/returns';
import { formatRupiah } from '@/lib/format';
import { submitReturn } from '@/lib/functions/returns';
import { PhotoError, preparePhoto } from '@/lib/photos/prepare';
import { MAX_RETURN_PHOTOS, RETURN_REASONS, refundEstimate, returnReason, type ReturnReason } from '@/lib/returns/claim';
import type { Order } from '@/lib/types/order';

interface Photo { blob: Blob; url: string; path?: string }

export function ReturnForm({ order }: { order: Order }) {
  const [reason, setReason] = useState<ReturnReason>();
  const [units, setUnits] = useState<number[]>(() => order.items.map((item) => (order.items.length === 1 ? item.quantity : 0)));
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const rule = returnReason(reason);
  const items = units.flatMap((quantity, index) => (quantity > 0 ? [{ index, quantity }] : []));
  const estimate = refundEstimate(order, items, reason);

  async function pick(files: File[]) {
    setBusy(true);
    setError('');
    try {
      for (const file of files.slice(0, MAX_RETURN_PHOTOS - photos.length)) {
        const blob = await preparePhoto(file);
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setPhotos((list) => [...list, { blob, url }]);
      }
    } catch (cause) {
      setError(cause instanceof PhotoError ? cause.message : 'Foto belum bisa diproses.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const detail = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (!reason || !rule) return setError('Pilih alasan retur.');
    if (!items.length) return setError('Pilih barang yang bermasalah.');
    if (rule.photo && !photos.length) return setError('Lampirkan minimal satu foto bukti.');
    setBusy(true);
    setError('');
    try {
      const paths: string[] = [];
      for (const photo of photos) paths.push(photo.path ??= await uploadReturnPhoto(order.userId, order.id, photo.blob));
      await submitReturn({ orderId: order.id, reason: detail || rule.label, reasonCode: reason, items, photos: paths });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pengajuan belum terkirim. Coba lagi.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 grid gap-4">
      <fieldset className="grid gap-1">
        <legend className="mb-1 font-medium">Alasan</legend>
        {RETURN_REASONS.map((option) => (
          <label key={option.id} className="flex min-h-10 items-center gap-2">
            <input type="radio" name="code" checked={reason === option.id} onChange={() => {
              setReason(option.id);
              if (option.id === 'not_received') setUnits(order.items.map((item) => item.quantity));
            }} className="size-4 accent-[var(--accent)]" />{option.label}
          </label>
        ))}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">Barang</legend>
        {order.items.map((item, index) => (
          <div key={`${item.sku}-${index}`} className="flex items-center justify-between gap-3">
            <span className="min-w-0"><span className="line-clamp-1">{item.name}</span><span className="text-xs text-neutral-600">{[item.color, item.size].filter(Boolean).join(', ')} · dibeli {item.quantity}</span></span>
            <select aria-label={`Jumlah retur ${item.name} ${item.size}`} value={units[index]} className="min-h-10 rounded-md border border-neutral-300 px-2"
              onChange={(event) => setUnits(units.map((value, i) => (i === index ? Number(event.target.value) : value)))}>
              {Array.from({ length: item.quantity + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        ))}
      </fieldset>
      <div className="grid gap-2">
        <p className="font-medium">Foto bukti {rule?.photo ? '(wajib)' : '(opsional)'}</p>
        <div className="flex flex-wrap gap-2">
          {photos.map((photo, index) => (
            <span key={photo.url} className="relative block h-20 w-20 overflow-hidden rounded-md bg-neutral-100">
              <Image src={photo.url} alt={`Foto bukti ${index + 1}`} fill unoptimized className="object-cover" />
              <button type="button" disabled={busy} aria-label={`Hapus foto ${index + 1}`} onClick={() => setPhotos(photos.filter((_, i) => i !== index))}
                className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center bg-black/60 text-white"><X size={16} aria-hidden /></button>
            </span>
          ))}
          {photos.length < MAX_RETURN_PHOTOS && (
            <button type="button" disabled={busy} onClick={() => input.current?.click()} className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-neutral-400 text-xs text-neutral-700">
              <ImagePlus size={22} aria-hidden />{photos.length}/{MAX_RETURN_PHOTOS}
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/*" multiple hidden aria-label="Pilih foto bukti"
          onChange={(event) => { void pick([...(event.target.files ?? [])]); event.target.value = ''; }} />
      </div>
      <label>Keterangan<textarea name="reason" maxLength={1000} rows={3} placeholder="Ceritakan masalahnya" className="block w-full rounded-md border border-neutral-300 p-2" /></label>
      {rule && estimate > 0 && (
        <div className="rounded-md bg-neutral-100 p-3">
          <p className="flex justify-between gap-3"><span>Perkiraan refund</span><strong className="text-accent">{formatRupiah(estimate)}</strong></p>
          <p className="mt-1 text-xs text-neutral-600">{rule.refundOnly ? 'Barang tidak perlu dikirim balik. Refund diproses setelah pengajuan disetujui.' : 'Setelah disetujui, kirim barangnya ke toko. Refund diproses setelah barang diperiksa.'}</p>
        </div>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50">{busy ? 'Memproses…' : 'Kirim pengajuan'}</button>
    </form>
  );
}
