'use client';

import { useState } from 'react';
import { SELLER_ORDER_FILTERS, SELLER_ORDER_PAGE_SIZE, useSellerOrders, type SellerOrderFilter } from '@/lib/data/orders';
import { OrdersTable } from '@/components/seller/OrdersTable';
import { BulkActionBar } from '@/components/seller/BulkActionBar';
import { biteshipRequestPickup } from '@/lib/functions/callable';

export default function SellerOrdersPage() {
  const { orders, loading, error: loadError, filter, setFilter, pageIndex, hasNext, nextPage, previousPage, reload } = useSellerOrders();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligibleOrders = orders.filter((o) => o.payment.status === 'paid');
  const selected = new Set((loading || loadError ? [] : eligibleOrders).filter((order) => selectedIds.has(order.id)).map((order) => order.id));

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
    setProcessing(true);
    setError(null);
    try {
      await biteshipRequestPickup(Array.from(selected));
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pesanan.');
    } finally {
      setProcessing(false);
    }
  }

  function handlePrintAwb() {
    if (selected.size > 20) {
      setError('Pilih maksimal 20 pesanan per batch label.');
      return;
    }
    const ids = encodeURIComponent(Array.from(selected).join(','));
    window.open(`/seller/orders/print-awb?ids=${ids}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-neutral-900">Pesanan</h1>
      <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-700">
        Antrean
        <select
          value={filter}
          onChange={(event) => { setSelectedIds(new Set()); setFilter(event.target.value as SellerOrderFilter); }}
          disabled={processing}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-neutral-900"
        >
          {SELLER_ORDER_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <p className="text-sm text-neutral-600">Halaman {pageIndex + 1} · maksimal {SELLER_ORDER_PAGE_SIZE} pesanan per halaman</p>
      <BulkActionBar count={selected.size} onMarkReady={handleMarkReady} onPrintAwb={handlePrintAwb} processing={processing} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
      {loading ? (
        <p className="text-neutral-500">Memuat pesanan...</p>
      ) : loadError ? null : (
        <OrdersTable orders={orders} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setSelectedIds(new Set()); reload(); }} disabled={loading || processing} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Muat ulang</button>
        <button type="button" onClick={() => { setSelectedIds(new Set()); previousPage(); }} disabled={loading || processing || pageIndex === 0} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Sebelumnya</button>
        <button type="button" onClick={() => { setSelectedIds(new Set()); nextPage(); }} disabled={loading || processing || !hasNext} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Berikutnya</button>
      </div>
    </div>
  );
}
