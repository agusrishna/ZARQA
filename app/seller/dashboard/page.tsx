'use client';

import Link from 'next/link';
import {
  BarChart3, Boxes, ChevronRight, LifeBuoy, Megaphone, MessageCircle, Package, ReceiptText, RotateCcw, Send, TicketPercent, Timer, TriangleAlert,
  Truck, Users, Wallet, Zap, type LucideIcon,
} from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { useShopCounts } from '@/lib/data/shopCounts';
import { useStockAlerts } from '@/lib/data/stock';
import { useStaffNotices } from '@/lib/data/staffNotices';
import { orderTabHref } from '@/lib/seller/orderTabs';
import { useSimpleMode } from '@/lib/seller/simpleMode';
import { helpForGroup } from '@/lib/seller/help';
import { Avatar, Card, CardTitle, figure } from '@/components/seller/SellerUi';
import { TodayCard } from '@/components/seller/TodayCard';

interface Advice { icon: LucideIcon; title: string; detail: string; href: string; action: string }

function StockAdvice() {
  const { alerts } = useStockAlerts();
  if (!alerts?.length) return null;
  return (
    <AdviceCard icon={Boxes} title={`${alerts.length >= 8 ? '8+' : alerts.length} produk hampir habis`}
      detail={alerts.slice(0, 2).map((a) => a.name || a.productId).join(', ')} href="/seller/stock" action="Cek stok" />
  );
}

function AdviceCard({ icon: Icon, title, detail, href, action }: Advice) {
  return (
    <Link href={href} className="flex w-64 shrink-0 snap-start gap-3 rounded-lg border border-neutral-200 p-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon size={20} aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-neutral-900">{title}</span>
        <span className="line-clamp-2 text-xs text-neutral-600">{detail}</span>
        <span className="mt-1 block text-xs font-semibold text-accent">{action} ›</span>
      </span>
    </Link>
  );
}

export default function SellerDashboardPage() {
  const { hasRole, isOwner } = useRole();
  const { data: counts } = useShopCounts();
  const simple = useSimpleMode();
  const { notices } = useStaffNotices(1);
  const canOrders = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance');
  const canReturns = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'returns_manager');
  const canChat = hasRole('operations', 'customer_support');
  const canStock = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'catalog_manager');
  const canProducts = hasRole('catalog_manager', 'warehouse_manager');

  const queues = [
    ...(canOrders ? [
      { label: 'Perlu Dikirim', count: counts?.toShip, href: orderTabHref({ tab: 'to_ship' }) },
      { label: 'Perlu Refund', count: counts?.refund, href: orderTabHref({ tab: 'cancelled', sub: 'refund' }) },
    ] : []),
    ...(canReturns ? [{ label: 'Retur', count: counts?.returns, href: '/seller/returns' }] : []),
    ...(canChat ? [{ label: 'Belum Dibalas', count: counts?.chats, href: '/seller/messages' }] : []),
  ];

  const tools: Array<{ label: string; href: string; icon: LucideIcon; show: boolean }> = [
    { label: 'Produk Saya', href: '/seller/products', icon: Package, show: canProducts },
    { label: 'Pesanan', href: '/seller/orders', icon: ReceiptText, show: canOrders },
    { label: 'Uang', href: '/seller/finance', icon: Wallet, show: hasRole('finance') },
    { label: 'Performa Toko', href: '/seller/performance', icon: BarChart3, show: !simple && hasRole('operations', 'marketing', 'finance') },
    { label: 'Pemasaran', href: '/seller/marketing', icon: Megaphone, show: hasRole('marketing') },
    { label: 'Voucher', href: '/seller/vouchers', icon: TicketPercent, show: !simple && hasRole('marketing') },
    { label: 'Stok', href: '/seller/stock', icon: Boxes, show: canStock },
    { label: 'Retur', href: '/seller/returns', icon: RotateCcw, show: canReturns },
    { label: 'Pelanggan', href: '/seller/customers', icon: Users, show: !simple && canChat },
    { label: 'Siaran', href: '/seller/broadcasts', icon: Send, show: !simple && isOwner },
    { label: 'Asisten', href: '/seller/assistant', icon: LifeBuoy, show: true },
  ].filter((tool) => tool.show);

  const advice: Advice[] = [
    ...(counts?.late ? [{ icon: Timer, title: `${counts.late} pesanan terlambat diproses`, detail: 'Sudah lebih dari 24 jam sejak dibayar.', href: orderTabHref({ tab: 'to_ship', sub: 'to_process', sort: 'oldest' as const }), action: 'Proses sekarang' }] : []),
    ...(counts?.failed ? [{ icon: TriangleAlert, title: `${counts.failed} pengiriman bermasalah`, detail: 'Paket tertunda, ditolak, atau kembali.', href: orderTabHref({ tab: 'failed' }), action: 'Tindak lanjuti' }] : []),
    ...(counts?.chats ? [{ icon: MessageCircle, title: `${counts.chats} chat belum dibalas`, detail: 'Jawaban cepat membantu pembeli yakin.', href: '/seller/messages', action: 'Balas chat' }] : []),
    ...(canProducts && isOwner ? [{ icon: Zap, title: 'Buat flash sale', detail: 'Tampilkan produk pilihan dengan hitung mundur di toko.', href: '/seller/products', action: 'Pilih produk' }] : []),
    ...(hasRole('marketing') ? [{ icon: TicketPercent, title: 'Tawarkan voucher', detail: 'Atur potongan, syarat, dan kuotanya.', href: '/seller/vouchers', action: 'Buat voucher' }] : []),
    ...(isOwner ? [{ icon: Truck, title: 'Periksa kurir aktif', detail: 'Pilih ekspedisi yang ditawarkan saat checkout.', href: '/seller/settings/shipping', action: 'Atur kurir' }] : []),
  ];

  return (
    <div className="mx-auto grid grid-cols-1 max-w-6xl gap-3 lg:grid-cols-2 lg:gap-4">
      <Card className="lg:col-span-2" label="Toko">
        <h1 className="sr-only">Beranda seller</h1>
        <div className="flex items-center gap-3">
          <Avatar name="Z" size={44} />
          <div className="min-w-0 flex-1"><p className="font-semibold text-neutral-900">ZARQA</p><p className="text-xs text-neutral-600">Toko fashion online</p></div>
          <Link href="/" target="_blank" className="flex items-center rounded-full border border-neutral-200 px-3 py-1.5 text-sm text-neutral-800">Lihat toko<ChevronRight size={14} aria-hidden="true" /></Link>
        </div>
        {queues.length > 0 && (
          <ul aria-label="Perlu dikerjakan" className="mt-4 flex border-t border-neutral-100 pt-3">
            {queues.map((queue) => (
              <li key={queue.label} className="min-w-0 flex-1">
                <Link href={queue.href} className="flex flex-col items-center gap-0.5 text-center">
                  <span className="text-xl font-semibold text-neutral-900">{figure(queue.count)}</span>
                  <span className="text-xs text-neutral-600">{queue.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card label="Alat toko" className="lg:col-span-2">
        <ul className="grid grid-flow-col grid-rows-1 gap-1 overflow-x-auto [grid-auto-columns:20%] [scrollbar-width:none] lg:[grid-auto-columns:1fr]">
          {tools.map(({ label, href, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex flex-col items-center gap-1.5 text-center text-xs text-neutral-800">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent"><Icon size={22} aria-hidden="true" /></span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      {hasRole('operations', 'finance') && <TodayCard showMargin={hasRole('finance')} />}

      {(advice.length > 0 || canStock) && (
        <Card label="Saran bisnis" className="min-w-0">
          <CardTitle>Saran bisnis</CardTitle>
          <div className="-mx-4 mt-3 flex snap-x gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
            {advice.map((item) => <AdviceCard key={item.title} {...item} />)}
            {canStock && <StockAdvice />}
          </div>
        </Card>
      )}

      <Card label="Kabar toko">
        <CardTitle href="/seller/notifications">Kabar toko</CardTitle>
        {!notices ? <p className="mt-3 text-sm text-neutral-600">Memuat…</p> : notices.length === 0
          ? <p className="mt-3 text-sm text-neutral-600">Belum ada kabar. Pesanan dibayar, retur, dan masalah pengiriman muncul di sini.</p> : (
            <ul className="mt-1">
              {notices.slice(0, 3).map((notice) => (
                <li key={notice.id} className="border-b border-neutral-100 last:border-b-0">
                  <Link href={notice.link.startsWith('/seller/') ? notice.link : '/seller/notifications'} className="block py-2.5">
                    <span className="block text-sm text-neutral-900">{notice.title}</span>
                    <span className="line-clamp-1 text-xs text-neutral-600">{notice.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Card>

      <Card label="Panduan untuk Anda">
        <CardTitle href="/seller/assistant">Panduan untuk Anda</CardTitle>
        <ul className="mt-1">
          {helpForGroup('recommended').slice(0, 4).map((topic) => (
            <li key={topic.id} className="border-b border-neutral-100 last:border-b-0">
              <Link href={`/seller/assistant?topik=${topic.id}`} className="flex items-center justify-between gap-3 py-3 text-sm text-neutral-900">
                {topic.question}<ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
