'use client';

import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Video, X } from 'lucide-react';
import { Thumb } from '@/components/seller/SellerUi';
import { Required } from '@/components/seller/product/FormUi';
import { uploadProductPhoto, uploadProductVideo } from '@/lib/data/productMedia';
import { PhotoError } from '@/lib/photos/prepare';
import { MAX_PHOTOS, movePhoto } from '@/lib/seller/productDraft';
import { cn } from '@/lib/cn';

export function MediaCard({ productId, images, videoUrl, onImages, onVideo, onBusy }: {
  productId: string; images: string[]; videoUrl: string; onImages: (change: (images: string[]) => string[]) => void; onVideo: (url: string) => void; onBusy: (busy: boolean) => void;
}) {
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [active, setActive] = useState('');
  const [seconds, setSeconds] = useState(0);
  const at = images.indexOf(active);

  async function work(label: string, job: () => Promise<void>) {
    setUploading(label); setError(''); onBusy(true);
    try { await job(); } catch (err) {
      setError(err instanceof PhotoError ? err.message : 'Berkas belum terunggah. Periksa koneksi lalu coba lagi.');
    } finally { setUploading(''); onBusy(false); }
  }

  const addPhotos = (files: File[]) => work('Mengunggah foto…', async () => {
    const room = MAX_PHOTOS - images.length;
    for (const file of files.slice(0, room)) {
      const url = await uploadProductPhoto(productId, file);
      onImages((current) => [...current, url]);
    }
    if (files.length > room) setError(`Hanya ${room} foto yang masuk. Batasnya ${MAX_PHOTOS} foto.`);
  });

  const remove = 'absolute -right-1.5 -top-1.5 z-10 flex size-7 items-center justify-center rounded-full border-2 border-white bg-neutral-500 text-white';
  const add = 'flex aspect-square w-full items-center justify-center rounded border border-dashed border-accent p-1 text-center text-sm text-accent disabled:opacity-50';
  return (
    <section aria-label="Media produk" className="rounded-xl bg-white p-3">
      <div className="mb-3 flex items-baseline justify-between"><h2 className="text-[15px] text-neutral-900">Media Produk<Required /></h2><span className="text-sm text-neutral-500">{images.length}/{MAX_PHOTOS}</span></div>
      <ul className="grid grid-cols-4 gap-2.5 sm:grid-cols-6">
        {images.map((src, i) => (
          <li key={src} className="relative">
            <button type="button" aria-label={`Atur foto ${i + 1}`} aria-pressed={active === src} onClick={() => setActive(active === src ? '' : src)}
              className={cn('block w-full overflow-hidden rounded [&>span]:!h-auto [&>span]:!w-full [&>span]:aspect-square', active === src && 'outline-2 outline-accent')}>
              <Thumb src={src} alt={`Foto ${i + 1}`} size={160} overlay={i === 0 ? 'Foto utama' : undefined} />
            </button>
            <button type="button" aria-label={`Hapus foto ${i + 1}`} onClick={() => onImages((current) => current.filter((url) => url !== src))} className={remove}><X size={14} aria-hidden="true" /></button>
          </li>
        ))}
        {images.length < MAX_PHOTOS && <li><button type="button" disabled={Boolean(uploading)} onClick={() => photoInput.current?.click()} className={add}>+ Tambah Foto</button></li>}
      </ul>
      {at >= 0 && (
        <div className="mt-3 flex items-center gap-2 text-sm">
          <button type="button" aria-label="Geser foto ke depan" disabled={at === 0} onClick={() => onImages((c) => movePhoto(c, at, at - 1))} className="flex size-10 items-center justify-center rounded border border-neutral-300 disabled:opacity-40"><ArrowLeft size={17} aria-hidden="true" /></button>
          <button type="button" disabled={at === 0} onClick={() => onImages((c) => movePhoto(c, at, 0))} className="min-h-10 flex-1 rounded border border-accent text-accent disabled:opacity-40">Jadikan foto utama</button>
          <button type="button" aria-label="Geser foto ke belakang" disabled={at === images.length - 1} onClick={() => onImages((c) => movePhoto(c, at, at + 1))} className="flex size-10 items-center justify-center rounded border border-neutral-300 disabled:opacity-40"><ArrowRight size={17} aria-hidden="true" /></button>
        </div>
      )}
      <div className="mt-3 grid grid-cols-4 gap-2.5 border-t border-neutral-100 pt-3 sm:grid-cols-6">
        {videoUrl ? (
          <div className="relative">
            <div className="relative aspect-square overflow-hidden rounded bg-black">
              <video src={videoUrl} preload="metadata" muted playsInline aria-label="Video produk" onLoadedMetadata={(e) => setSeconds(Math.round(e.currentTarget.duration) || 0)} className="h-full w-full object-contain" />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-1.5 text-xs leading-6 text-white"><Video size={14} aria-hidden="true" />{seconds > 0 && `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</span>
            </div>
            <button type="button" aria-label="Hapus video" onClick={() => onVideo('')} className={remove}><X size={14} aria-hidden="true" /></button>
          </div>
        ) : <button type="button" disabled={Boolean(uploading)} onClick={() => videoInput.current?.click()} className={add}>+ Tambah Video</button>}
        <p className="col-span-3 self-center text-xs text-neutral-600">Ketuk foto untuk mengatur urutannya. Video maksimal 10 MB; MP4 paling aman untuk semua HP.</p>
      </div>
      {uploading && <p role="status" className="mt-2 text-sm text-neutral-600">{uploading}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <input ref={photoInput} type="file" accept="image/*" multiple hidden aria-label="Pilih foto produk" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void addPhotos(files); }} />
      <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" hidden aria-label="Pilih video produk" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void work('Mengunggah video…', async () => onVideo(await uploadProductVideo(productId, file))); }} />
    </section>
  );
}
