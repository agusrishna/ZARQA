'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Wallet, Package, Truck, Star, RotateCcw, XCircle, ChevronRight, Coins, Ticket, Heart, MapPin,
  Settings, ShoppingCart, BookOpen, Bell, HelpCircle, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useCart } from '@/lib/data/cart';
import { usePointBalance } from '@/lib/data/loyalty';
import { useActiveVouchers } from '@/lib/data/vouchers';
import { useWishlistIds } from '@/lib/data/wishlist';
import { useOrderCounts } from '@/lib/data/orderCounts';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { ProductGrid } from '@/components/customer/ProductGrid';

function Badge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}

function Card({ title, link, children }: { title: string; link?: { href: string; label: string }; children: ReactNode }) {
  return (
    <section aria-label={title} className="mx-3 rounded-xl bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
        {link && (
          <Link href={link.href} className="flex items-center text-sm text-neutral-500">
            {link.label} <ChevronRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function Tile({ href, icon: Icon, label, sub, count }: { href: string; icon: LucideIcon; label: string; sub?: string; count?: number }) {
  return (
    <Link href={href} className="flex flex-col items-center gap-1.5 text-center">
      <span className="relative text-neutral-800"><Icon size={26} strokeWidth={1.6} aria-hidden /><Badge count={count} /></span>
      <span className="text-xs text-neutral-800">{label}</span>
      {sub && <span className="text-xs font-medium text-accent">{sub}</span>}
    </Link>
  );
}

function Row({ href, icon: Icon, label, hint }: { href: string; icon: LucideIcon; label: string; hint?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 py-3 text-sm text-neutral-900">
      <Icon size={20} className="text-accent" aria-hidden />
      <span className="flex-1">{label}</span>
      {hint && <span className="text-xs text-accent">{hint}</span>}
      <ChevronRight size={16} className="text-neutral-400" aria-hidden />
    </Link>
  );
}

function BoxLink({ href, icon: Icon, label, hint }: { href: string; icon: LucideIcon; label: string; hint?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 rounded-lg border border-neutral-200 p-3 text-sm">
      <Icon size={20} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-neutral-900">{label}</span>
        {hint && <span className="block truncate text-xs text-accent">{hint}</span>}
      </span>
      <ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden />
    </Link>
  );
}

function Recommendations() {
  const { data } = useActiveProductsQuery();
  if (!data?.length) return null;
  const picks = [...data].sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0)).slice(0, 20);
  return (
    <section aria-label="Kamu Mungkin Juga Suka">
      <div className="flex items-center gap-3 px-6 pt-4">
        <span className="h-px flex-1 bg-neutral-300" />
        <h2 className="text-sm font-semibold text-neutral-800">Kamu Mungkin Juga Suka</h2>
        <span className="h-px flex-1 bg-neutral-300" />
      </div>
      <ProductGrid products={picks} />
    </section>
  );
}

/** Shopee-style "Saya" tab: orders by status, wallet, shortcuts and help. */
export default function ProfilePage() {
  const { user, loading } = useAuth();
  const { itemCount } = useCart();
  const balance = usePointBalance(user?.uid);
  const { vouchers } = useActiveVouchers();
  const { ids: wishlist } = useWishlistIds();
  const counts = useOrderCounts(user?.uid);

  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat…</p>;
  if (!user) {
    return (
      <p className="p-6 text-center text-sm text-neutral-500">
        <Link href="/login" className="font-semibold text-neutral-900 underline">Masuk</Link> untuk melihat akun Anda.
      </p>
    );
  }

  const name = user.displayName || 'Pengguna ZARQA';
  const since = user.metadata.creationTime
    ? new Date(user.metadata.creationTime).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
    : null;

  return (
    <div className="space-y-3 bg-neutral-100 pb-6">
      <header className="bg-accent px-4 pb-14 pt-4 text-white [background-image:radial-gradient(circle_at_20%_20%,rgba(255,255,255,.08)_0,transparent_40%),radial-gradient(circle_at_85%_0,rgba(255,255,255,.1)_0,transparent_35%)]">
        <div className="flex justify-end gap-4">
          <Link href="/profile/settings" aria-label="Pengaturan akun"><Settings size={24} aria-hidden /></Link>
          <Link href="/cart" aria-label="Keranjang" className="relative"><ShoppingCart size={24} aria-hidden /><Badge count={itemCount} /></Link>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-white bg-white/15 text-2xl font-bold">
            {name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{name}</p>
            <p className="text-sm opacity-85">
              {balance === undefined ? '…' : balance.toLocaleString('id-ID')} Poin{since && <> · Member sejak {since}</>}
            </p>
          </div>
        </div>
      </header>

      <Link href="/profile/points" className="relative z-10 mx-3 -mt-11 flex items-center gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm text-neutral-900 shadow-sm">
        <Coins size={20} className="text-accent" aria-hidden />
        <span className="flex-1">Tukar Poin ZARQA jadi potongan belanja</span>
        <ChevronRight size={16} aria-hidden />
      </Link>

      <Card title="Pesanan Saya" link={{ href: '/orders', label: 'Lihat Riwayat Pesanan' }}>
        <div className="grid grid-cols-4 gap-2">
          <Tile href="/orders?tab=unpaid" icon={Wallet} label="Belum Bayar" count={counts?.unpaid} />
          <Tile href="/orders?tab=preparing" icon={Package} label="Dikemas" count={counts?.preparing} />
          <Tile href="/orders?tab=shipped" icon={Truck} label="Dikirim" count={counts?.shipped} />
          <Tile href="/orders?tab=completed" icon={Star} label="Beri Penilaian" />
        </div>
        <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100">
          <Row href="/orders?tab=returns" icon={RotateCcw} label="Pengembalian & Retur" />
          <Row href="/orders?tab=cancelled" icon={XCircle} label="Pesanan Dibatalkan" />
        </div>
      </Card>

      <Card title="Dompet Saya">
        <div className="grid grid-cols-4 gap-2">
          <Tile href="/profile/points" icon={Coins} label="Poin ZARQA" sub={balance === undefined ? '…' : balance.toLocaleString('id-ID')} />
          <Tile href="/profile/vouchers" icon={Ticket} label="Voucher Saya" sub={vouchers.length ? `${vouchers.length} Voucher` : 'Lihat'} />
          <Tile href="/wishlist" icon={Heart} label="Favorit Saya" sub={wishlist.length ? `${wishlist.length} Produk` : 'Lihat'} />
          <Tile href="/profile/addresses" icon={MapPin} label="Alamat Saya" sub="Atur" />
        </div>
      </Card>

      <Card title="Aktivitas Saya">
        <div className="grid grid-cols-2 gap-2">
          <BoxLink href="/wishlist" icon={Heart} label="Favorit Saya" />
          <BoxLink href="/profile/points" icon={Coins} label="Riwayat Poin" />
          <BoxLink href="/artikel" icon={BookOpen} label="Artikel & Tips" hint="Inspirasi gaya" />
          <BoxLink href="/profile/settings" icon={Bell} label="Pengaturan Notifikasi" />
        </div>
      </Card>

      <Card title="Bantuan">
        <div className="divide-y divide-neutral-100">
          <Row href="/bantuan" icon={HelpCircle} label="Pusat Bantuan" />
        </div>
      </Card>

      <Recommendations />
    </div>
  );
}
