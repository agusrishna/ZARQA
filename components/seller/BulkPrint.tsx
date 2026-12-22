'use client';

import { useState } from 'react';
import Link from 'next/link';
import { canPrintLabel } from '@/lib/seller/bulkActions';
import { courierName } from '@/lib/seller/pickingList';
import { printLabels, printPickingList } from '@/lib/seller/printDocuments';
import type { ResiSender } from '@/lib/seller/orderResiLabel';
import { paperLabel, type ResiDesign } from '@/lib/seller/resiLabel';
import { Card, PillButton, PillRow } from '@/components/seller/SellerUi';
import type { Order } from '@/lib/types/order';

export const MAX_ORDERS = 100;

type Show = 'all' | 'label' | 'no-label';

export function BulkPrint({ orders, more, sender, design }: { orders: Order[]; more: boolean; sender: ResiSender | null; design: ResiDesign }) {
  const [courier, setCourier] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [picked, setPicked] = useState<Set<string>>(() => new Set(orders.map((order) => order.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const couriers = [...new Set(orders.map(courierName))];
  const visible = orders.filter((order) => (!courier || courierName(order) === courier)
    && (show === 'all' || canPrintLabel(order) === (show === 'label')));
  // Only what is on screen prints, so a filter never hides a selected order.
  const chosen = visible.filter((order) => picked.has(order.id));
  const labels = chosen.filter(canPrintLabel);
  const allChosen = visible.length > 0 && chosen.length === visible.length;

  function toggle(ids: string[], on: boolean) {
    setPicked((previous) => {
      const next = new Set(previous);
      for (const id of ids) { if (on) next.add(id); else next.delete(id); }
      return next;
    });
  }
  async function print(kind: 'labels' | 'picks') {
    setBusy(true);
    setError('');
    setError(kind === 'labels' ? await printLabels(labels, sender, design) : printPickingList(chosen));
    setBusy(false);
  }

  const button = 'min-h-12 flex-1 rounded-md px-3 text-sm font-semibold disabled:opacity-40';
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Cetak massal</h1>
      {more && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-950">Menampilkan {MAX_ORDERS} pesanan terlama. Sisanya muncul setelah pesanan ini dikirim.</p>}
      <PillRow label="Status resi">
        <PillButton active={show === 'all'} onClick={() => setShow('all')}>Semua</PillButton>
        <PillButton active={show === 'label'} onClick={() => setShow('label')}>Sudah ada resi</PillButton>
        <PillButton active={show === 'no-label'} onClick={() => setShow('no-label')}>Belum ada resi</PillButton>
      </PillRow>
      {couriers.length > 1 && (
        <PillRow label="Kurir">
          <PillButton active={!courier} onClick={() => setCourier('')}>Semua kurir</PillButton>
          {couriers.map((name) => <PillButton key={name} active={courier === name} onClick={() => setCourier(name)}>{name}</PillButton>)}
        </PillRow>
      )}
      <Card label="Pesanan yang dicetak" className="py-1">
        <label className="flex min-h-12 items-center gap-3 border-b border-neutral-200 text-sm font-medium text-neutral-900">
          <input type="checkbox" checked={allChosen} disabled={!visible.length} onChange={() => toggle(visible.map((order) => order.id), !allChosen)} className="size-5 accent-accent" />
          Pilih semua ({visible.length})
        </label>
        {visible.length === 0 && <p className="py-4 text-sm text-neutral-600">Tidak ada pesanan untuk pilihan ini.</p>}
        <ul className="divide-y divide-neutral-100">
          {visible.map((order) => (
            <li key={order.id}>
              <label className="flex items-start gap-3 py-3 text-sm">
                <input type="checkbox" checked={picked.has(order.id)} onChange={(event) => toggle([order.id], event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-accent" />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-3">
                    <span className="truncate font-medium text-neutral-900">{order.shipping.customer_name}</span>
                    <span className="shrink-0 text-neutral-700">{courierName(order)}</span>
                  </span>
                  <span className="block truncate text-neutral-700">{order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}</span>
                  <span className="block truncate text-xs text-neutral-600">{canPrintLabel(order) ? `Resi ${order.shipping.waybill_number}` : 'Belum ada resi, atur pengiriman dulu'}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Card>
      <div className="sticky bottom-0 z-10 -mx-3 grid gap-2 border-t border-neutral-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">
          <button type="button" disabled={busy || !chosen.length} onClick={() => print('picks')} className={`${button} border border-accent bg-white text-accent`}>Picking list A4 ({chosen.length})</button>
          <button type="button" disabled={busy || !labels.length} onClick={() => print('labels')} className={`${button} bg-accent text-white`}>{busy ? 'Menyiapkan…' : `Cetak resi (${labels.length})`}</button>
        </div>
        <p className="text-xs text-neutral-600">Format resi {paperLabel(design)}. <Link href="/seller/settings/label" className="text-accent underline">Ubah format</Link></p>
      </div>
    </div>
  );
}
