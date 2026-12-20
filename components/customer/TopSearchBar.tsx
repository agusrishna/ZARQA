'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { NotificationBell } from '@/components/customer/NotificationBell';

export function TopSearchBar() {
  const pathname = usePathname();
  // /search renders its own dedicated search header instead.
  if (pathname.startsWith('/search')) return null;

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-neutral-200 bg-neutral-900 px-4 py-3">
      <Link href="/" className="shrink-0 text-lg font-extrabold tracking-tight text-white">
        ZARQA
      </Link>
      <Link
        href="/search"
        className="flex flex-1 items-center gap-2 rounded-full bg-white px-3 py-2 text-sm text-neutral-400"
      >
        <Search size={16} />
        Cari produk...
      </Link>
      <NotificationBell />
    </header>
  );
}
