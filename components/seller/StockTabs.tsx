'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRole } from '@/lib/auth/useRole';
import { useSimpleMode } from '@/lib/seller/simpleMode';
import { cn } from '@/lib/cn';

/** The three stock pages read as one "Stok" page. */
export function StockTabs() {
  const pathname = usePathname();
  const { isOwner, hasRole } = useRole();
  const simple = useSimpleMode();
  const tabs = [
    { href: '/seller/stock', label: 'Hampir habis', show: hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'catalog_manager') },
    { href: '/seller/stock-counts', label: 'Hitung stok', show: hasRole('operations', 'warehouse_manager', 'warehouse_staff') },
    { href: '/seller/dead-stock', label: 'Tidak laku', show: isOwner },
  ].filter((tab) => tab.show && !(simple && tab.href === '/seller/dead-stock' && pathname !== tab.href));
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Bagian stok" className="mx-auto flex w-full max-w-4xl rounded-xl bg-white">
      {tabs.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}
          className={cn('flex min-h-11 flex-1 items-center justify-center border-b-2 text-sm', pathname === href ? 'border-accent font-semibold text-accent' : 'border-transparent text-neutral-600')}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
