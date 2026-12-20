'use client';

import Link from 'next/link';
import { useRole } from '@/lib/auth/useRole';

export default function SellerMenuPage() {
  const { isOwner } = useRole();
  const links = [
    ['Produk dan stok', '/seller/products'],
    ['Retur dan pembatalan', '/seller/returns'],
    ['Voucher toko', '/seller/vouchers'],
    ['Performa penjualan', '/seller/performance'],
    ...(isOwner ? [
      ['Tampilan beranda', '/seller/storefront'],
      ['Keuangan', '/seller/finance'],
      ['Rekonsiliasi pembayaran', '/seller/payments'],
      ['Akses staf', '/seller/users'],
      ['Gudang dan kurir', '/seller/settings/shipping'],
    ] : []),
  ];
  return <section className="mx-auto max-w-2xl space-y-4"><h1 className="font-serif text-3xl text-neutral-900">Menu seller</h1><p className="text-sm text-neutral-700">Buka pekerjaan dan pengaturan sesuai akses Anda.</p><nav aria-label="Alat seller" className="overflow-hidden rounded-xl border border-neutral-200 bg-white">{links.map(([label, href]) => <Link key={href} href={href} className="flex min-h-14 items-center justify-between border-b border-neutral-200 px-4 text-sm font-medium text-neutral-900 last:border-b-0 hover:bg-neutral-50"><span>{label}</span><span aria-hidden="true">›</span></Link>)}</nav></section>;
}
