'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { getDownloadURL, ref } from 'firebase/storage';
import { ImagePlus } from 'lucide-react';
import { storage } from '@/lib/firebase/client';
import { PhotoError, preparePhoto } from '@/lib/photos/prepare';
import { BottomSheet } from '@/components/ui/BottomSheet';

/** A photo in a message. Storage rules decide who may open it. */
export function ChatPhoto({ path }: { path: string }) {
  const [state, setState] = useState<{ path: string; url?: string }>();
  useEffect(() => {
    let live = true;
    getDownloadURL(ref(storage, path)).then(
      (url) => { if (live) setState({ path, url }); },
      () => { if (live) setState({ path }); },
    );
    return () => { live = false; };
  }, [path]);
  if (state?.path !== path) return <span role="status" className="flex h-40 w-40 items-center justify-center rounded-lg bg-neutral-200 text-xs text-neutral-600">Memuat foto…</span>;
  if (!state.url) return <span className="block text-xs text-neutral-600">Foto belum dapat dimuat.</span>;
  return (
    <a href={state.url} target="_blank" rel="noreferrer" aria-label="Buka foto" className="relative block h-48 w-48 max-w-full overflow-hidden rounded-lg bg-neutral-200">
      {/* Unoptimized: a private photo must not enter the public image cache. */}
      <Image src={state.url} alt="Foto dari chat" fill unoptimized className="object-cover" />
    </a>
  );
}

/** Picks one photo, shows it, and sends it only after the sender confirms. */
export function ChatPhotoButton({ disabled, onSend, className, children }: {
  disabled?: boolean; /** Resolves to an error message, or '' once the photo is sent. */ onSend: (photo: Blob) => Promise<string>; className?: string; children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const url = photo?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const blob = await preparePhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (cause) {
      setError(cause instanceof PhotoError ? cause.message : 'Foto belum bisa diproses.');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!photo) return;
    setBusy(true);
    const problem = await onSend(photo.blob);
    setBusy(false);
    setError(problem);
    if (!problem) setPhoto(null);
  }

  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden aria-label="Pilih foto"
        onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ''; }} />
      <button type="button" aria-label="Kirim foto" disabled={disabled || busy} onClick={() => input.current?.click()} className={className}>
        {children ?? <ImagePlus size={26} aria-hidden />}
      </button>
      <BottomSheet open={photo !== null || error !== ''} onOpenChange={(open) => { if (!open && !busy) { setPhoto(null); setError(''); } }} title="Kirim Foto">
        <div className="grid gap-3 pb-2">
          {photo && <span className="relative block h-72 w-full overflow-hidden rounded-lg bg-neutral-100"><Image src={photo.url} alt="Foto yang akan dikirim" fill unoptimized className="object-contain" /></span>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {photo && <button type="button" disabled={busy} onClick={() => void send()} className="min-h-11 rounded-md bg-accent font-medium text-white disabled:opacity-50">{busy ? 'Mengirim…' : 'Kirim foto'}</button>}
        </div>
      </BottomSheet>
    </>
  );
}
