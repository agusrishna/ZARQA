'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SELLER_ORDER_FILTERS, SELLER_ORDER_PAGE_SIZE, parseSellerOrderFilter, useSellerOrders, type SellerOrderFilter } from '@/lib/data/orders';
import { OrdersTable } from '@/components/seller/OrdersTable';
import { BulkActionBar } from '@/components/seller/BulkActionBar';
import { biteshipRequestPickup } from '@/lib/functions/callable';
import { canPrintLabel, canRequestPickup } from '@/lib/seller/bulkActions';
import { PickupBatchFeedback } from '@/components/seller/PickupBatchFeedback';
import type { PickupBatchOutcome } from '@/lib/shipping/pickupBatch';

function SellerOrdersContent({ filter }: { filter: SellerOrderFilter }) {
  const router = useRouter();
  const { orders, loading, error: loadError, pageIndex, hasNext, nextPage, previousPage, reload } = useSellerOrders(filter);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [orderId, setOrderId] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickupOutcome, setPickupOutcome] = useState<PickupBatchOutcome | null>(null);
  const [nowSeconds, setNowSeconds] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = window.setInterval(() => setNowSeconds(Math.floor(Date.now() / 1000)), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const eligibleOrders = orders.filter((order) => canRequestPickup(order) || canPrintLabel(order));
  const selected = new Set((loading || loadError ? [] : eligibleOrders).filter((order) => selectedIds.has(order.id)).map((order) => order.id));
  const pickupIds = eligibleOrders.filter((order) => selected.has(order.id) && canRequestPickup(order)).map((order) => order.id);
  const labelIds = eligibleOrders.filter((order) => selected.has(order.id) && canPrintLabel(order)).map((order) => order.id);

  function changeFilter(next: SellerOrderFilter) {
    if (next === filter) return;
    const url = new URL(window.location.href);
    if (next === 'all') url.searchParams.delete('queue');
    else url.searchParams.set('queue', next);
    window.history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function openOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = orderId.trim();
    if (!id || id.length > 128 || id === '.' || id === '..' || id.includes('/') || id.includes('\\')) {
      setLookupError('Masukkan ID pesanan yang valid.');
      return;
    }
    setLookupError('');
    router.push(`/seller/orders/${encodeURIComponent(id)}`);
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

  async function handleMarkReady() {
    if (pickupIds.length === 0) return;
    setProcessing(true);
    setError(null);
    setPickupOutcome(null);
    try {
      const outcome = await biteshipRequestPickup(pickupIds);
      setPickupOutcome(outcome);
      // Require a fresh, deliberate selection after an uncertain response.
      setSelectedIds(new Set());
    } catch (err) {
      setSelectedIds(new Set());
      setError(err instanceof Error ? err.message : 'Status pickup belum pasti. Periksa pesanan sebelum mencoba lagi.');
    } finally {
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

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-neutral-900">Pesanan</h1>
      <form onSubmit={openOrder} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm text-neutral-700">
          Cari nomor pesanan
          <input
            value={orderId}
            onChange={(event) => { setOrderId(event.target.value); setLookupError(''); }}
            placeholder="Masukkan ID lengkap"
            maxLength={128}
            autoComplete="off"
            className="w-full rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-neutral-900 sm:w-72"
          />
        </label>
        <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white">Buka pesanan</button>
        {lookupError && <p role="alert" className="w-full text-sm text-red-700">{lookupError}</p>}
      </form>
      <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-700">
        Antrean
        <select
          value={filter}
          onChange={(event) => changeFilter(event.target.value as SellerOrderFilter)}
          disabled={processing}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-neutral-900"
        >
          {SELLER_ORDER_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <p className="text-sm text-neutral-600">Halaman {pageIndex + 1} · maksimal {SELLER_ORDER_PAGE_SIZE} pesanan per halaman</p>
      <BulkActionBar count={selected.size} pickupCount={pickupIds.length} labelCount={labelIds.length} onMarkReady={handleMarkReady} onPrintAwb={handlePrintAwb} processing={processing} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      {pickupOutcome && <PickupBatchFeedback outcome={pickupOutcome} />}
      {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
      {loading ? (
        <p className="text-neutral-500">Memuat pesanan...</p>
      ) : loadError ? null : (
        <OrdersTable orders={orders} selected={selected} onToggle={toggle} onToggleAll={toggleAll} nowSeconds={nowSeconds} />
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setSelectedIds(new Set()); reload(); }} disabled={loading || processing} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Muat ulang</button>
        <button type="button" onClick={() => { setSelectedIds(new Set()); previousPage(); }} disabled={loading || processing || pageIndex === 0} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Sebelumnya</button>
        <button type="button" onClick={() => { setSelectedIds(new Set()); nextPage(); }} disabled={loading || processing || !hasNext} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Berikutnya</button>
      </div>
    </div>
  );
}

function SellerOrdersFromUrl() {
  const searchParams = useSearchParams();
  const filter = parseSellerOrderFilter(searchParams.get('queue'));
  return <SellerOrdersContent key={filter} filter={filter} />;
}

export default function SellerOrdersPage() {
  return <Suspense fallback={<p role="status" className="text-neutral-500">Memuat antrean pesanan...</p>}><SellerOrdersFromUrl /></Suspense>;
}
