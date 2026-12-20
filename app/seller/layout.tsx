'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';

export default function SellerLayout({ children }: { children: ReactNode }) {
  const { loading: authLoading } = useAuth();
  const { isStaff, isOwner, loading } = useRole();

  if (authLoading || loading) {
    return <p className="p-6 text-center text-neutral-500">Memuat...</p>;
  }

  if (!isStaff) {
    return (
      <div className="p-6 text-center">
        <p className="text-neutral-700">Halaman ini khusus untuk staff.</p>
        <a href="/login" className="mt-2 inline-block text-sm underline">Masuk sebagai staff</a>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-neutral-50">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-neutral-200 bg-white px-4 py-3">
        <Link href="/seller/dashboard" className="text-lg font-bold text-neutral-900">
          ZARQA Seller Center
        </Link>
        <nav className="flex flex-wrap items-center gap-3 text-sm text-neutral-600">
          <Link href="/seller/dashboard">Dashboard</Link>
          <Link href="/seller/orders">Pesanan</Link>
          <Link href="/seller/returns">Retur</Link>
          <Link href="/seller/messages">Pesan</Link>
          <Link href="/seller/products">Produk</Link>
          <Link href="/seller/vouchers">Voucher</Link>
          {isOwner && <Link href="/seller/payments">Pembayaran</Link>}
          {isOwner && <Link href="/seller/finance">Keuangan</Link>}
          {isOwner && <Link href="/seller/users">Pengguna</Link>}
        </nav>
      </header>
      <main className="flex-1 p-4">{children}</main>
    </div>
  );
}
