'use client';

import Link from 'next/link';
import { BarChart3, Coins, LayoutTemplate, Package, TicketPercent } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';

export default function SellerMarketingPage() {
  const { hasRole, isOwner: storeOwner } = useRole();
  const isOwner = hasRole('catalog_manager', 'marketing');
  const tools = [
    { href: '/seller/vouchers', title: 'Voucher toko', detail: 'Atur potongan dan kuota yang berlaku saat checkout.', icon: TicketPercent },
    ...(hasRole('catalog_manager', 'warehouse_manager') ? [{ href: '/seller/products', title: 'Pilihan produk', detail: 'Perbarui foto, harga, stok, dan rincian produk.', icon: Package }] : []),
    ...(isOwner ? [{ href: '/seller/storefront', title: 'Beranda toko', detail: 'Tentukan pesan utama yang dilihat pembeli.', icon: LayoutTemplate }] : []),
    ...(storeOwner ? [{ href: '/seller/settings/loyalty', title: 'Poin loyalitas', detail: 'Atur cara pembeli mendapat dan memakai poin.', icon: Coins }] : []),
    ...(storeOwner ? [{ href: '/seller/attribution', title: 'Atribusi promosi', detail: 'Lihat kanal, kampanye, dan voucher yang menghasilkan pesanan lunas.', icon: BarChart3 }] : []),
  ];
  return <section className="mx-auto max-w-5xl space-y-5">
    <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">ZARQA Seller Center</p><h1 className="mt-1 font-serif text-3xl text-neutral-900">Pusat pemasaran</h1><p className="mt-2 text-sm text-neutral-700">Kelola materi dan penawaran ZARQA dari alat yang sudah aktif.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{tools.map(({ href, title, detail, icon: Icon }) => <Link key={href} href={href} className="rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"><Icon className="text-accent" aria-hidden="true" /><h2 className="mt-4 text-lg font-semibold text-neutral-900">{title}</h2><p className="mt-1 text-sm text-neutral-700">{detail}</p></Link>)}</div>
    <p className="rounded-lg bg-neutral-100 p-4 text-sm text-neutral-700">Kampanye terjadwal, live commerce, jaringan affiliate, dan iklan Shopee belum tersedia di ZARQA. Fitur itu memerlukan layanan dan aturan bisnis ZARQA sendiri sebelum dapat digunakan.</p>
  </section>;
}
