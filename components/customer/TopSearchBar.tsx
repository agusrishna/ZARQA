'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, MessageCircleMore, Search, ShoppingBag } from 'lucide-react';
import { NotificationBell } from '@/components/customer/NotificationBell';
import { useCart } from '@/lib/data/cart';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useUnreadChatNotices } from '@/lib/data/notifications';

export function TopSearchBar() {
  const pathname = usePathname();
  const router = useRouter();
  const isProduct = pathname.startsWith('/product/');
  const { itemCount } = useCart();
  const { user } = useAuth();
  const unreadChats = useUnreadChatNotices(user?.uid).length;
  // /search and the chat screens render their own headers instead.
  if (pathname.startsWith('/search') || pathname.startsWith('/chat')) return null;

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-neutral-200 bg-neutral-900 px-4 py-3 sm:px-8">
      {isProduct && <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))} aria-label="Kembali" className="shrink-0 text-white lg:hidden"><ArrowLeft size={22} aria-hidden="true" /></button>}
      <Link href="/" className={`shrink-0 text-lg font-extrabold tracking-tight text-white ${isProduct ? 'max-lg:hidden' : ''}`}>
        ZARQA
      </Link>
      <Link
        href="/search"
        className="flex flex-1 items-center gap-2 rounded-full bg-white px-3 py-2 text-sm text-neutral-400"
      >
        <Search size={16} />
        Cari produk...
      </Link>
      <nav aria-label="Navigasi pembeli desktop" className="hidden items-center gap-4 text-sm text-white lg:flex">
        <Link href="/kategori" className="hover:underline">Kategori</Link>
        <Link href="/deals" className="hover:underline">Deals</Link>
        <Link href="/orders" className="hover:underline">Pesanan</Link>
        <Link href="/profile" className="hover:underline">Akun</Link>
      </nav>
      <Link href="/cart" aria-label={`Keranjang, ${itemCount} produk`} className="relative text-white focus-visible:outline-2 focus-visible:outline-white">
        <ShoppingBag size={21} aria-hidden="true" />
        {itemCount > 0 && <span className="absolute -right-2 -top-2 rounded-full bg-highlight px-1 text-[10px] font-bold text-neutral-900">{itemCount > 99 ? '99+' : itemCount}</span>}
      </Link>
      <NotificationBell />
      <Link href={user ? '/chat' : '/login'} aria-label={unreadChats ? `Chat, ${unreadChats} balasan baru` : 'Chat'} className="relative text-white focus-visible:outline-2 focus-visible:outline-white">
        <MessageCircleMore size={22} aria-hidden="true" />
        {unreadChats > 0 && <span className="absolute -right-2 -top-2 rounded-full bg-highlight px-1 text-[10px] font-bold text-neutral-900">{unreadChats > 9 ? '9+' : unreadChats}</span>}
      </Link>
    </header>
  );
}
