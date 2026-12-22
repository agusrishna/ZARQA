'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpDown, BellRing, ListFilter, Printer, X } from 'lucide-react';
import { SELLER_ORDER_PAGE_SIZE, filterConstraint, tabConstraints, useSellerOrders } from '@/lib/data/orders';
import { useShopCounts } from '@/lib/data/shopCounts';
import { ALL_ORDERS, describeOrderQueue, orderQueueKey, parseOrderQueue, sameOrderQueue, withOrderQueue, type OrderQueueFilter } from '@/lib/seller/orderFilters';
import { ORDER_TABS, orderTabClauses, orderTabHref, parseOrderTab, type OrderTabState } from '@/lib/seller/orderTabs';
import { OrderQueueControls } from '@/components/seller/OrderQueueControls';
import { OrdersTable } from '@/components/seller/OrdersTable';
import { OrderCard } from '@/components/seller/OrderCard';
import { OrderTabsNav } from '@/components/seller/OrderTabsNav';
import { BulkActionBar } from '@/components/seller/BulkActionBar';
import { EmptyState, ErrorNote, Loading, PillLink, PillRow } from '@/components/seller/SellerUi';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useRole } from '@/lib/auth/useRole';
import { biteshipRequestPickup } from '@/lib/functions/callable';
import { canPrintLabel, canRequestPickup } from '@/lib/seller/bulkActions';
import { byCourier, canPick } from '@/lib/seller/pickingList';
import { printPickingList } from '@/lib/seller/printDocuments';
import { PickupBatchFeedback } from '@/components/seller/PickupBatchFeedback';
import type { PickupBatchOutcome } from '@/lib/shipping/pickupBatch';
import type { Order } from '@/lib/types/order';

const box = 'flex min-h-10 flex-1 items-center justify-between gap-2 rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-800';

// `filter` is a payment/shipping combination or saved view; without it the list follows the status tab.
function SellerOrdersContent({ filter, state }: { filter: OrderQueueFilter | null; state: OrderTabState }) {
  const router = useRouter();
  const { hasRole } = useRole();
  const canChat = hasRole('operations', 'customer_support');
  const { data: counts } = useShopCounts();
  const queryKey = filter ? orderQueueKey(filter) : `${state.tab}:${state.sub ?? ''}`;
  const { orders, loading, error: loadError, pageIndex, hasNext, nextPage, previousPage, reload } = useSellerOrders(
    queryKey, filter ? filterConstraint(filter) : tabConstraints(orderTabClauses(state)), filter ? 'newest' : state.sort,
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickupOutcome, setPickupOutcome] = useState<PickupBatchOutcome | null>(null);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [nowSeconds, setNowSeconds] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = window.setInterval(() => setNowSeconds(Math.floor(Date.now() / 1000)), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const tab = ORDER_TABS.find((t) => t.id === state.tab)!;
  const eligibleOrders = orders.filter((order) => canRequestPickup(order) || canPrintLabel(order));
  const selected = new Set((loading || loadError ? [] : eligibleOrders).filter((order) => selectedIds.has(order.id)).map((order) => order.id));
  const pickupIds = eligibleOrders.filter((order) => selected.has(order.id) && canRequestPickup(order)).map((order) => order.id);
  const labelIds = eligibleOrders.filter((order) => selected.has(order.id) && canPrintLabel(order)).map((order) => order.id);

  const pickOrders = byCourier(eligibleOrders.filter((order) => selected.has(order.id) && canPick(order)));

  function changeFilter(next: OrderQueueFilter) {
    setFilterOpen(false);
    if (sameOrderQueue(next, ALL_ORDERS)) { router.push(orderTabHref({ tab: 'all' })); return; }
    const url = withOrderQueue(new URL('/seller/orders', window.location.origin), next);
    router.push(`${url.pathname}${url.search}`);
  }

  function toggle(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds((prev) => {
      if (eligibleOrders.length > 0 && eligibleOrders.every((o) => prev.has(o.id))) return new Set();
      return new Set(eligibleOrders.map((o) => o.id));
    });
  }

  async function requestPickup(ids: string[]) {
    setConfirming(null);
    setProcessing(true);
    setError(null);
    setPickupOutcome(null);
    try {
      setPickupOutcome(await biteshipRequestPickup(ids));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status pickup belum pasti. Periksa pesanan sebelum mencoba lagi.');
    } finally {
      // Require a fresh, deliberate selection, above all after an uncertain response.
      setSelectedIds(new Set());
      setProcessing(false);
    }
  }

  function handlePrintAwb() {
    if (labelIds.length === 0) return;
    if (labelIds.length > 20) {
      setError('Pilih maksimal 20 pesanan per batch label.');
      return;
    }
    const ids = encodeURIComponent(labelIds.join(','));
    window.open(`/seller/orders/print-awb?ids=${ids}`, '_blank', 'noopener,noreferrer');
  }

  const move = (go: () => void) => { setSelectedIds(new Set()); go(); };
  const pageButton = 'rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm disabled:opacity-40';

  return (
    <div className="mx-auto grid grid-cols-1 max-w-6xl gap-3">
      <h1 className="sr-only">Pesanan</h1>
      <OrderTabsNav active={filter ? null : state.tab} />

      {!filter && state.tab === 'to_ship' && Boolean(counts?.late) && (
        <Link href={orderTabHref({ tab: 'to_ship', sub: 'to_process', sort: 'oldest' })} className="flex items-center gap-3 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-950">
          <BellRing size={18} className="shrink-0" aria-hidden="true" />
          <span className="flex-1">{counts?.late} pesanan sudah lewat 24 jam sejak dibayar.</span>
          <span className="shrink-0 rounded border border-amber-900 px-2 py-1 text-xs font-semibold">Cek sekarang</span>
        </Link>
      )}

      {!filter && tab.subs && (
        <PillRow label="Rincian status">
          <PillLink href={orderTabHref({ tab: tab.id, sort: state.sort })} active={!state.sub}>Semua</PillLink>
          {tab.subs.map((sub) => <PillLink key={sub.id} href={orderTabHref({ tab: tab.id, sub: sub.id, sort: state.sort })} active={state.sub === sub.id}>{sub.label}</PillLink>)}
        </PillRow>
      )}

      <div className="flex gap-2 lg:max-w-md">
        {filter ? (
          <Link href={orderTabHref({ tab: 'to_ship' })} aria-label={`Hapus filter ${describeOrderQueue(filter)}`} className={box}>
            <span className="truncate font-medium text-accent">{describeOrderQueue(filter)}</span><X size={16} className="shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <Link href={orderTabHref({ ...state, sort: state.sort === 'oldest' ? 'newest' : 'oldest' })} scroll={false} className={box}>
            <span>Urutkan: {state.sort === 'oldest' ? 'Terlama' : 'Terbaru'}</span><ArrowUpDown size={15} className="shrink-0" aria-hidden="true" />
          </Link>
        )}
        <button type="button" onClick={() => setFilterOpen(true)} disabled={processing} className={box}><span>Filter</span><ListFilter size={16} aria-hidden="true" /></button>
      </div>

      {!filter && state.tab === 'to_ship' && (
        <Link href="/seller/orders/bulk-print" className="flex items-center justify-between gap-3 rounded-md bg-white px-3 py-2.5 text-sm font-medium text-accent">
          <span className="flex items-center gap-2"><Printer size={18} aria-hidden="true" />Cetak massal resi dan picking list</span><span aria-hidden="true">›</span>
        </Link>
      )}

      <BulkActionBar count={selected.size} pickupCount={pickupIds.length} labelCount={labelIds.length} pickCount={pickOrders.length} onPrintPicks={() => setError(printPickingList(pickOrders) || null)} onMarkReady={() => setConfirming(pickupIds)} onPrintAwb={handlePrintAwb} processing={processing} />
      {error && <ErrorNote>{error}</ErrorNote>}
      {pickupOutcome && <PickupBatchFeedback outcome={pickupOutcome} />}
      {loadError && <ErrorNote onRetry={reload}>{loadError}</ErrorNote>}

      {loading ? <Loading>Memuat pesanan…</Loading> : loadError ? null : orders.length === 0 ? (
        <EmptyState title="Belum ada pesanan di sini" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} nowSeconds={nowSeconds} selected={selected.has(order.id)} onToggle={toggle}
                onPickup={(o) => setConfirming([o.id])} busy={processing} canChat={canChat} />
            ))}
          </div>
          <OrdersTable orders={orders} selected={selected} onToggle={toggle} onToggleAll={toggleAll} nowSeconds={nowSeconds} />
        </>
      )}

      {(pageIndex > 0 || hasNext) && (
        <nav aria-label="Halaman pesanan" className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => move(previousPage)} disabled={loading || processing || pageIndex === 0} className={pageButton}>Sebelumnya</button>
          <span className="text-xs text-neutral-600">Halaman {pageIndex + 1} · {SELLER_ORDER_PAGE_SIZE} per halaman</span>
          <button type="button" onClick={() => move(nextPage)} disabled={loading || processing || !hasNext} className={pageButton}>Berikutnya</button>
        </nav>
      )}

      <BottomSheet open={filterOpen} onOpenChange={setFilterOpen} title="Filter pesanan">
        <OrderQueueControls filter={filter ?? ALL_ORDERS} onChange={changeFilter} disabled={processing} />
      </BottomSheet>
      <PickupConfirm orders={orders} ids={confirming} onClose={() => setConfirming(null)} onConfirm={requestPickup} />
    </div>
  );
}

function PickupConfirm({ orders, ids, onClose, onConfirm }: {
  orders: Order[]; ids: string[] | null; onClose: () => void; onConfirm: (ids: string[]) => void;
}) {
  const picked = orders.filter((order) => ids?.includes(order.id));
  return (
    <BottomSheet open={ids !== null} onOpenChange={(open) => { if (!open) onClose(); }} title="Atur pengiriman"
      footer={<button type="button" onClick={() => ids && onConfirm(ids)} className="min-h-12 w-full rounded-md bg-accent font-semibold text-white">Minta kurir jemput</button>}>
      <p className="text-sm text-neutral-700">Kurir dipesan lewat Biteship untuk {picked.length} pesanan. Pastikan barangnya sudah siap dikemas.</p>
      <ul className="mt-3 divide-y divide-neutral-100 text-sm">
        {picked.map((order) => (
          <li key={order.id} className="flex justify-between gap-3 py-2">
            <span className="min-w-0 truncate text-neutral-900">{order.shipping.customer_name}</span>
            <span className="shrink-0 uppercase text-neutral-600">{order.shipping.courier} {order.shipping.courier_service}</span>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}

function SellerOrdersFromUrl() {
  const searchParams = useSearchParams();
  const parsed = parseOrderQueue(searchParams);
  const filter = sameOrderQueue(parsed, ALL_ORDERS) ? null : parsed;
  const state = parseOrderTab(searchParams);
  return <SellerOrdersContent key={filter ? orderQueueKey(filter) : orderTabHref(state)} filter={filter} state={state} />;
}

export default function SellerOrdersPage() {
  return <Suspense fallback={<Loading>Memuat pesanan…</Loading>}><SellerOrdersFromUrl /></Suspense>;
}
