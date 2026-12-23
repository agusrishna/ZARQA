'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, TicketPercent, Bell, User } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { unreadBadge, useUnreadNotificationCount } from '@/lib/data/notifications';
import { cn } from '@/lib/cn';

const tabs = [
  { href: '/', label: 'Beranda', icon: Home, match: (p: string) => p === '/' },
  { href: '/kategori', label: 'Kategori', icon: LayoutGrid, match: (p: string) => p.startsWith('/kategori') },
  { href: '/deals', label: 'Deals', icon: TicketPercent, match: (p: string) => p.startsWith('/deals') },
  { href: '/notifications', label: 'Notifikasi', icon: Bell, match: (p: string) => p.startsWith('/notifications') },
];

// These routes render their own fixed bottom action bar, so the tab nav
// would overlap it — Shopee's own app hides the tab bar the same way.
const hiddenPrefixes = ['/product/', '/checkout', '/cart', '/chat/'];

export function BottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const unread = useUnreadNotificationCount(user?.uid);
  const profileHref = user ? '/profile' : '/login';
  const profileActive = pathname.startsWith('/profile') || pathname.startsWith('/orders') || pathname.startsWith('/login') || pathname.startsWith('/register');

  // An order's own pages carry their action bar too (pay, cancel, complete).
  if (hiddenPrefixes.some((prefix) => pathname.startsWith(prefix)) || /^\/orders\/[^/]+/.test(pathname)) return null;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 mx-auto flex w-full max-w-3xl items-stretch border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      {tabs.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px]',
              active ? 'font-semibold text-accent' : 'text-neutral-600'
            )}
          >
            <span className="relative">
              <Icon size={20} strokeWidth={active ? 2.5 : 2} />
              {href === '/notifications' && unread > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                  {unreadBadge(unread)}
                </span>
              )}
            </span>
            {label}
          </Link>
        );
      })}
      <Link
        href={profileHref}
        className={cn(
          'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px]',
          profileActive ? 'font-semibold text-accent' : 'text-neutral-600'
        )}
      >
        <User size={20} strokeWidth={profileActive ? 2.5 : 2} />
        Saya
      </Link>
    </nav>
  );
}
