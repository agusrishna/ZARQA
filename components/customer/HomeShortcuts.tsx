'use client';

import Link from 'next/link';
import { BookOpen, Coins, Heart, HelpCircle, LayoutGrid, Package, Sparkles, Ticket, TicketPercent, TrendingUp, Zap } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { usePointBalance } from '@/lib/data/loyalty';
import { useActiveVouchers } from '@/lib/data/vouchers';

const SHORTCUTS = [
  { href: '/deals', label: 'Flash Sale & Deals', icon: Zap },
  { href: '/search?sort=bestselling', label: 'Terlaris', icon: TrendingUp },
  { href: '/search?sort=newest', label: 'Baru Datang', icon: Sparkles },
  { href: '/kategori', label: 'Semua Kategori', icon: LayoutGrid },
  { href: '/profile/vouchers', label: 'Voucher Toko', icon: TicketPercent },
  { href: '/orders', label: 'Lacak Pesanan', icon: Package },
  { href: '/wishlist', label: 'Favorit Saya', icon: Heart },
  { href: '/profile/points', label: 'Poin ZARQA', icon: Coins },
  { href: '/artikel', label: 'Jurnal Gaya', icon: BookOpen },
  { href: '/bantuan', label: 'Pusat Bantuan', icon: HelpCircle },
];

/** Points and voucher bar over the icon menu, as on a marketplace home screen. */
export function HomeShortcuts() {
  const { user } = useAuth();
  const balance = usePointBalance(user?.uid);
  const { vouchers, loading } = useActiveVouchers();
  const cell = 'flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5';

  return (
    <div className="bg-white px-3 pb-3 pt-3 sm:px-8">
      <div className="flex divide-x divide-neutral-200 rounded-lg border border-neutral-200">
        <Link href={user ? '/profile/points' : '/login'} className={cell}>
          <Coins size={20} className="shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-neutral-900">{!user ? 'Masuk' : balance === undefined ? '…' : `${balance.toLocaleString('id-ID')} Poin`}</span>
            <span className="block truncate text-xs text-neutral-600">{user ? 'Pakai saat checkout' : 'Kumpulkan Poin ZARQA'}</span></span>
        </Link>
        <Link href="/profile/vouchers" className={cell}>
          <Ticket size={20} className="shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-neutral-900">{loading ? '…' : vouchers.length ? `${vouchers.length} Voucher` : 'Voucher'}</span>
            <span className="block truncate text-xs text-neutral-600">{loading || vouchers.length ? 'Siap dipakai' : 'Belum ada saat ini'}</span></span>
        </Link>
      </div>
      <nav aria-label="Menu cepat" className="mt-4 grid grid-cols-5 gap-x-1 gap-y-4 lg:grid-cols-10">
        {SHORTCUTS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex flex-col items-center gap-1.5 text-center text-xs leading-tight text-neutral-800">
            <span className="flex size-11 items-center justify-center rounded-2xl border border-neutral-200 bg-accent-soft text-accent"><Icon size={22} aria-hidden="true" /></span>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
