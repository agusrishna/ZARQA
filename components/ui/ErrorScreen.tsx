'use client';

import Link from 'next/link';

/** Shown instead of a blank screen when a page fails to render. */
export function ErrorScreen({ home, retry }: { home: string; retry: () => void }) {
  return (
    <div role="alert" className="grid justify-items-center gap-3 px-6 py-16 text-center">
      <h1 className="text-lg font-semibold text-neutral-900">Halaman ini gagal dimuat</h1>
      <p className="max-w-sm text-sm text-neutral-700">Periksa koneksi internet, lalu coba lagi.</p>
      <button type="button" onClick={retry} className="min-h-12 rounded-lg bg-accent px-6 font-semibold text-white">Coba lagi</button>
      <Link href={home} className="flex min-h-11 items-center text-sm text-accent underline">Ke beranda</Link>
    </div>
  );
}
