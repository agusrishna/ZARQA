'use client';

import Link from 'next/link';
import { useRole } from '@/lib/auth/useRole';

export default function SellerMenuPage() {
  const { isOwner, hasRole } = useRole();
  const links = [
    ...(hasRole('catalog_manager', 'warehouse_manager') ? [['Produk dan stok', '/seller/products']] : []),
    ...(hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'catalog_manager') ? [['Stok menipis', '/seller/stock']] : []),
    ...(hasRole('returns_manager', 'operations', 'warehouse_manager', 'warehouse_staff') ? [['Retur dan pembatalan', '/seller/returns']] : []),
    ...(hasRole('operations', 'warehouse_manager', 'warehouse_staff') ? [['Riwayat stock opname', '/seller/stock-counts']] : []),
    ...(hasRole('customer_support', 'operations') ? [['Pelanggan', '/seller/customers']] : []),
    ...(hasRole('marketing') ? [['Voucher toko', '/seller/vouchers']] : []),
    ...(isOwner ? [['Paket hemat', '/seller/bundles']] : []),
    ...(isOwner ? [['Stok mati', '/seller/dead-stock']] : []),
    ...(isOwner ? [['Artikel', '/seller/articles']] : []),
    ...(isOwner ? [['Siaran ke pembeli', '/seller/broadcasts']] : []),
    ...(isOwner ? [['Atribusi promosi', '/seller/attribution']] : []),
    ...(hasRole('operations', 'marketing', 'finance') ? [['Performa penjualan', '/seller/performance']] : []),
    ...(hasRole('catalog_manager', 'marketing') ? [['Tampilan beranda', '/seller/storefront']] : []),
    ...(hasRole('finance') ? [['Keuangan', '/seller/finance'], ['Rekonsiliasi pembayaran', '/seller/payments']] : []),
    ...(isOwner ? [['Akses staf', '/seller/users'], ['Log audit', '/seller/audit'], ['Gudang dan kurir', '/seller/settings/shipping']] : []),
  ];
  return <section className="mx-auto max-w-2xl space-y-4"><h1 className="font-serif text-3xl text-neutral-900">Menu seller</h1><p className="text-sm text-neutral-700">Buka pekerjaan dan pengaturan sesuai akses Anda.</p><nav aria-label="Alat seller" className="overflow-hidden rounded-xl border border-neutral-200 bg-white">{links.map(([label, href]) => <Link key={href} href={href} className="flex min-h-14 items-center justify-between border-b border-neutral-200 px-4 text-sm font-medium text-neutral-900 last:border-b-0 hover:bg-neutral-50"><span>{label}</span><span aria-hidden="true">›</span></Link>)}</nav></section>;
}
