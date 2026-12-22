'use client';

import Link from 'next/link';
import {
  Banknote, Boxes, ClipboardCheck, ExternalLink, FileSearch, Landmark, LifeBuoy, Package, Palette, Printer, ReceiptText, Truck, HandCoins, Undo2, UserRound, UsersRound, Wallet,
} from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { useShopCounts } from '@/lib/data/shopCounts';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { shopRating } from '@/lib/seller/performance';
import { orderTabHref } from '@/lib/seller/orderTabs';
import { Avatar, Card, CardTitle, RowLink, figure } from '@/components/seller/SellerUi';

const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner', operations: 'Operasional', warehouse_manager: 'Kepala gudang', warehouse_staff: 'Staf gudang', customer_support: 'Layanan pelanggan',
  catalog_manager: 'Pengelola katalog', marketing: 'Pemasaran', finance: 'Keuangan', returns_manager: 'Pengelola retur',
};

export default function SellerMenuPage() {
  const { user } = useAuth();
  const { isOwner, hasRole, roles } = useRole();
  const { data: counts } = useShopCounts();
  const { data: products } = useActiveProductsQuery();
  const rating = products ? shopRating(products) : undefined;
  const canOrders = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance');
  const canStock = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'catalog_manager');
  const canCount = hasRole('operations', 'warehouse_manager', 'warehouse_staff');
  const canDecorate = hasRole('catalog_manager', 'marketing');

  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl items-start gap-3 lg:grid-cols-2 lg:gap-4">
      <Card className="lg:col-span-2" label="Toko dan akun">
        <h1 className="sr-only">Menu seller</h1>
        <div className="flex items-center gap-3">
          <Avatar name="Z" size={52} />
          <div className="min-w-0"><p className="text-lg font-semibold text-neutral-900">ZARQA</p>
            <p className="truncate text-xs text-neutral-600">{user?.displayName || 'Staf'} · {roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')}</p></div>
        </div>
        <div className="mt-4 flex divide-x divide-neutral-200 border-t border-neutral-100 pt-3 text-sm font-medium text-accent">
          <Link href="/" target="_blank" className="flex flex-1 items-center justify-center gap-2 py-1"><ExternalLink size={16} aria-hidden="true" />Lihat toko</Link>
          {canDecorate && <Link href="/seller/storefront" className="flex flex-1 items-center justify-center gap-2 py-1"><Palette size={16} aria-hidden="true" />Dekorasi toko</Link>}
        </div>
      </Card>

      <Card label="Data performa">
        <CardTitle href={hasRole('operations', 'marketing', 'finance') ? '/seller/performance' : undefined} more="Performa">Data performa</CardTitle>
        <div className="mt-1">
          <RowLink href="/seller/products" title="Penilaian toko" value={rating === undefined ? '–' : rating ? `${rating.average.toLocaleString('id-ID')}/5 (${rating.count})` : 'Belum ada ulasan'} />
          {canOrders && <RowLink href={orderTabHref({ tab: 'to_ship', sub: 'to_process', sort: 'oldest' })} title="Terlambat diproses" detail="Lewat batas kirim" value={figure(counts?.late)} />}
          {canOrders && <RowLink href={orderTabHref({ tab: 'failed' })} title="Pengiriman bermasalah" value={figure(counts?.failed)} />}
        </div>
      </Card>

      {hasRole('finance') && (
        <Card label="Keuangan">
          <CardTitle>Keuangan</CardTitle>
          <div className="mt-1">
            <RowLink href="/seller/finance/balance" icon={<Banknote size={20} />} title="Saldo toko" />
            <RowLink href="/seller/finance/income" icon={<Wallet size={20} />} title="Penghasilan saya" />
            <RowLink href="/seller/finance" icon={<ReceiptText size={20} />} title="Ringkasan keuangan" />
            <RowLink href="/seller/payments" icon={<Landmark size={20} />} title="Rekonsiliasi pembayaran" />
          </div>
        </Card>
      )}

      {(canStock || hasRole('catalog_manager', 'warehouse_manager')) && (
        <Card label="Produk dan gudang">
          <CardTitle>Produk dan gudang</CardTitle>
          <div className="mt-1">
            {hasRole('catalog_manager', 'warehouse_manager') && <RowLink href="/seller/products" icon={<Package size={20} />} title="Produk saya" />}
            {canStock && <RowLink href="/seller/stock" icon={<Boxes size={20} />} title="Stok menipis" />}
            {canCount && <RowLink href="/seller/stock-counts" icon={<ClipboardCheck size={20} />} title="Riwayat stock opname" />}
            {isOwner && <RowLink href="/seller/dead-stock" icon={<Boxes size={20} />} title="Stok mati" />}
          </div>
        </Card>
      )}

      <Card label="Kontak dan bantuan">
        <CardTitle>Kontak dan bantuan</CardTitle>
        <div className="mt-1">
          <RowLink href="/seller/assistant" icon={<LifeBuoy size={20} />} title="Pusat panduan" />
          {hasRole('customer_support', 'operations') && <RowLink href="/seller/customers" icon={<UsersRound size={20} />} title="Pelanggan" />}
        </div>
      </Card>

      <Card label="Pengaturan">
        <CardTitle>Pengaturan</CardTitle>
        <div className="mt-1">
          <RowLink href="/profile" icon={<UserRound size={20} />} title="Profil saya" />
          {isOwner && <RowLink href="/seller/settings/shipping" icon={<Truck size={20} />} title="Jasa kirim" detail="Kurir, pengiriman instan, dan alamat gudang" />}
          {isOwner && <RowLink href="/seller/settings/cod" icon={<HandCoins size={20} />} title="Bayar di Tempat (COD)" detail="Nyalakan COD, batas nilai, dan biaya" />}
          {isOwner && <RowLink href="/seller/settings/returns" icon={<Undo2 size={20} />} title="Retur dan refund" detail="Batas waktu dan refund otomatis" />}
          {canOrders && <RowLink href="/seller/settings/label" icon={<Printer size={20} />} title="Pengaturan cetak label" detail="Format kertas dan desain resi" />}
          {isOwner && <RowLink href="/seller/users" icon={<UsersRound size={20} />} title="Akses staf" />}
          {isOwner && <RowLink href="/seller/audit" icon={<FileSearch size={20} />} title="Log audit" />}
        </div>
      </Card>
    </div>
  );
}
