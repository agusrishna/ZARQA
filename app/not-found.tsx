import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="grid justify-items-center gap-3 px-6 py-16 text-center">
      <h1 className="text-lg font-semibold text-neutral-900">Halaman tidak ditemukan</h1>
      <p className="max-w-sm text-sm text-neutral-700">Produk atau halaman ini mungkin sudah tidak ada.</p>
      <Link href="/" className="flex min-h-12 items-center rounded-lg bg-accent px-6 font-semibold text-white">Ke beranda</Link>
    </div>
  );
}
