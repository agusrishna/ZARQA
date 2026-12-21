'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, House, Megaphone, MessageCircle, Package, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { UNREAD_CAP, useStaffUnreadCount } from '@/lib/data/staffNotices';

function NoticeBell({ uid }: { uid?: string }) {
  const unread = useStaffUnreadCount(uid);
  const label = unread > UNREAD_CAP ? `${UNREAD_CAP}+` : String(unread);
  return (
    <Link href="/seller/notifications" aria-label={unread ? `Notifikasi, ${label} baru` : 'Notifikasi'}
      className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-900">
      <Bell size={20} aria-hidden="true" />
      {unread > 0 && (
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-5 text-white">
          {label}
        </span>
      )}
    </Link>
  );
}

export default function SellerLayout({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { isStaff, isOwner, hasRole, loading } = useRole();
  const pathname = usePathname();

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
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-neutral-200 bg-white px-4 py-3">
        <Link href="/seller/dashboard" className="text-lg font-bold text-neutral-900">
          ZARQA Seller Center
        </Link>
        <div className="order-last lg:order-none"><NoticeBell uid={user?.uid} /></div>
        <nav aria-label="Navigasi seller desktop" className="hidden flex-wrap items-center gap-3 text-sm text-neutral-600 lg:flex">
          <Link href="/seller/dashboard">Dashboard</Link>
          {hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance') && <Link href="/seller/orders">Pesanan</Link>}
          {hasRole('returns_manager', 'operations', 'warehouse_manager', 'warehouse_staff') && <Link href="/seller/returns">Retur</Link>}
          {hasRole('customer_support', 'operations') && <Link href="/seller/messages">Pesan</Link>}
          {hasRole('customer_support', 'operations') && <Link href="/seller/customers">Pelanggan</Link>}
          {hasRole('catalog_manager', 'warehouse_manager') && <Link href="/seller/products">Produk</Link>}
          {hasRole('marketing') && <Link href="/seller/vouchers">Voucher</Link>}
          {hasRole('marketing') && <Link href="/seller/marketing">Pemasaran</Link>}
          {hasRole('finance') && <Link href="/seller/payments">Pembayaran</Link>}
          {hasRole('finance') && <Link href="/seller/finance">Keuangan</Link>}
          {hasRole('operations', 'marketing', 'finance') && <Link href="/seller/performance">Performa</Link>}
          {hasRole('catalog_manager', 'marketing') && <Link href="/seller/storefront">Beranda toko</Link>}
          {isOwner && <Link href="/seller/users">Pengguna</Link>}
          {isOwner && <Link href="/seller/audit">Audit</Link>}
        </nav>
      </header>
      <main className="flex-1 p-4 pb-24 lg:pb-4">{children}</main>
      <nav aria-label="Navigasi seller ponsel dan tablet" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[
          { href: '/seller/dashboard', label: 'Beranda', icon: House },
          ...(hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance') ? [{ href: '/seller/orders', label: 'Pesanan', icon: Package }] : []),
          ...(hasRole('customer_support', 'operations') ? [{ href: '/seller/messages', label: 'Pesan', icon: MessageCircle }] : []),
          ...(hasRole('marketing') ? [{ href: '/seller/marketing', label: 'Promosi', icon: Megaphone }] : []),
          { href: '/seller/menu', label: 'Menu', icon: UserRound },
        ].map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href === '/seller/menu' && ['/seller/products', '/seller/stock', '/seller/returns', '/seller/finance', '/seller/payments', '/seller/users', '/seller/storefront', '/seller/performance', '/seller/audit', '/seller/settings', '/seller/bundles', '/seller/customers', '/seller/attribution', '/seller/articles', '/seller/broadcasts', '/seller/stock-counts', '/seller/dead-stock'].some((prefix) => pathname.startsWith(prefix)));
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${active ? 'text-accent' : 'text-neutral-700'}`}>
            <Icon size={19} aria-hidden="true" />{label}
          </Link>;
        })}
      </nav>
    </div>
  );
}
