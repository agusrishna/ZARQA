'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Bell, House, MessageCircle, Package, ReceiptText, Search, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { useShopCounts } from '@/lib/data/shopCounts';
import { UNREAD_CAP, useStaffUnreadCount } from '@/lib/data/staffNotices';
import { PushRefresh } from '@/components/PushRefresh';
import { SELLER_TABS, sellerPage } from '@/lib/seller/pageTitles';
import { useSimpleMode } from '@/lib/seller/simpleMode';
import { cn } from '@/lib/cn';

function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span aria-hidden="true" className={cn('absolute min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-4 text-white', className)}>
      {count > UNREAD_CAP ? `${UNREAD_CAP}+` : count}
    </span>
  );
}

const iconButton = 'relative inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-800 focus-visible:outline-2 focus-visible:outline-accent';

const TAB_TITLE: Record<string, string> = {
  '/seller/dashboard': 'ZARQA', '/seller/orders': 'Pesanan', '/seller/messages': 'Chat',
  '/seller/products': 'Produk Saya', '/seller/menu': 'Saya',
};

export default function SellerLayout({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { isStaff, isOwner, hasRole, loading } = useRole();
  const pathname = usePathname();
  const { data: counts } = useShopCounts();
  const unread = useStaffUnreadCount(isStaff ? user?.uid : undefined);
  const simple = useSimpleMode();

  if (authLoading || loading) {
    return <p role="status" className="p-6 text-center text-neutral-600">Memuat…</p>;
  }

  if (!isStaff) {
    return (
      <div className="p-6 text-center">
        <p className="text-neutral-700">Halaman ini khusus untuk staff.</p>
        <a href="/login" className="mt-2 inline-block text-sm underline">Masuk sebagai staff</a>
      </div>
    );
  }

  const canOrders = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance');
  const canChat = hasRole('customer_support', 'operations');
  const chats = counts?.chats ?? 0;
  const isTab = SELLER_TABS.includes(pathname);
  const page = sellerPage(pathname);

  const tabs = [
    { href: '/seller/dashboard', label: 'Beranda', icon: House, badge: 0 },
    ...(canOrders ? [{ href: '/seller/orders', label: 'Pesanan', icon: ReceiptText, badge: counts?.toShip ?? 0, what: 'perlu dikirim' }] : []),
    ...(canChat ? [{ href: '/seller/messages', label: 'Chat', icon: MessageCircle, badge: chats }] : []),
    ...(hasRole('catalog_manager', 'warehouse_manager') ? [{ href: '/seller/products', label: 'Produk', icon: Package, badge: 0 }] : []),
    { href: '/seller/menu', label: 'Saya', icon: UserRound, badge: 0 },
  ];

  return (
    <div className="flex min-h-screen w-full flex-col bg-neutral-100">
      <PushRefresh audience="staff" />
      <header className="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-neutral-200 bg-white px-2 lg:gap-4 lg:px-4 print:hidden">
        {!isTab && (
          <Link href={page.parent} aria-label="Kembali" className={cn(iconButton, 'text-accent lg:hidden')}><ArrowLeft size={22} aria-hidden="true" /></Link>
        )}
        <p className={cn('min-w-0 flex-1 truncate text-lg font-semibold text-neutral-900 lg:hidden', isTab && 'pl-2')}>{isTab ? TAB_TITLE[pathname] : page.title}</p>
        <Link href="/seller/dashboard" className="hidden shrink-0 text-lg font-bold text-neutral-900 lg:block">ZARQA Seller Center</Link>
        <nav aria-label="Navigasi seller desktop" className="hidden flex-1 flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm text-neutral-700 lg:flex">
          {canOrders && <Link href="/seller/orders">Pesanan</Link>}
          {!simple && hasRole('returns_manager', 'operations', 'warehouse_manager', 'warehouse_staff') && <Link href="/seller/returns">Retur</Link>}
          {canChat && <Link href="/seller/messages">Chat</Link>}
          {!simple && canChat && <Link href="/seller/customers">Pelanggan</Link>}
          {hasRole('catalog_manager', 'warehouse_manager') && <Link href="/seller/products">Produk</Link>}
          {hasRole('marketing') && <Link href="/seller/marketing">Pemasaran</Link>}
          {hasRole('finance') && <Link href="/seller/finance">Uang</Link>}
          {!simple && hasRole('operations', 'marketing', 'finance') && <Link href="/seller/performance">Performa</Link>}
          {!simple && hasRole('catalog_manager', 'marketing') && <Link href="/seller/storefront">Dekorasi toko</Link>}
          {!simple && isOwner && <Link href="/seller/users">Staf</Link>}
          {!simple && <Link href="/seller/assistant">Asisten</Link>}
          <Link href="/seller/menu">Semua menu</Link>
        </nav>
        <div className="flex shrink-0 items-center">
          {pathname === '/seller/products' ? <Link href="/seller/products?cari=1" aria-label="Cari produk" className={iconButton}><Search size={21} aria-hidden="true" /></Link>
            : canOrders && <Link href="/seller/orders/search" aria-label="Cari pesanan" className={iconButton}><Search size={21} aria-hidden="true" /></Link>}
          {canChat && !isTab && (
            <Link href="/seller/messages" aria-label={chats ? `Chat, ${chats} belum dibalas` : 'Chat'} className={cn(iconButton, 'lg:hidden')}>
              <MessageCircle size={21} aria-hidden="true" /><CountBadge count={chats} className="right-0 top-0.5" />
            </Link>
          )}
          <Link href="/seller/notifications" aria-label={unread ? `Notifikasi, ${unread} baru` : 'Notifikasi'} className={cn(iconButton, !isTab && canChat && 'max-lg:hidden')}>
            <Bell size={21} aria-hidden="true" /><CountBadge count={unread} className="right-0 top-0.5" />
          </Link>
        </div>
      </header>
      <main className={cn('flex-1 p-3 lg:p-6 lg:pb-6', isTab ? 'pb-24' : 'pb-6')}>{children}</main>
      {isTab && (
        <nav aria-label="Navigasi seller ponsel dan tablet" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {tabs.map(({ href, label, icon: Icon, badge, what = 'belum dibalas' }: { href: string; label: string; icon: typeof House; badge: number; what?: string }) => {
            const active = pathname === href;
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined} aria-label={badge ? `${label}, ${badge} ${what}` : undefined}
                className={cn('flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px]', active ? 'font-semibold text-accent' : 'text-neutral-600')}>
                <span className="relative"><Icon size={21} strokeWidth={active ? 2.4 : 1.8} aria-hidden="true" /><CountBadge count={badge} className="-right-2.5 -top-1.5" /></span>
                {label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
