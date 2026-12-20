'use client';

import { useState } from 'react';
import { ExportTooLargeError, fetchPaidOrdersForExport } from '@/lib/data/finance';
import { MAX_EXPORT_ORDERS, financeCsv, financeCsvName } from '@/lib/seller/financeCsv';
import type { FinancePeriod } from '@/lib/seller/financePeriod';

function seconds(value: unknown) {
  if (typeof value === 'number') return value;
  const raw = (value as { seconds?: unknown } | undefined)?.seconds;
  return typeof raw === 'number' ? raw : undefined;
}

export function FinanceCsvButton({ period }: { period: FinancePeriod }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});

  async function download() {
    setState({ busy: true });
    try {
      const orders = await fetchPaidOrdersForExport(period, MAX_EXPORT_ORDERS);
      const csv = financeCsv(orders.map((order) => ({
        orderId: order.id,
        paidAtSeconds: seconds(order.payment.paid_at),
        status: order.status,
        subtotal: order.financials.subtotal,
        discount: order.financials.discount ?? 0,
        shippingFee: order.financials.shipping_fee,
        total: order.financials.total,
      })));
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = financeCsvName(period);
      link.click();
      URL.revokeObjectURL(url);
      setState({});
    } catch (error) {
      setState({
        error: error instanceof ExportTooLargeError
          ? `Lebih dari ${MAX_EXPORT_ORDERS.toLocaleString('id-ID')} pesanan. Pecah periode menjadi lebih pendek.`
          : 'CSV belum dapat dibuat. Coba lagi.',
      });
    }
  }

  return (
    <div className="grid justify-items-start gap-1">
      <button type="button" onClick={download} disabled={state.busy}
        className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium disabled:opacity-40">
        {state.busy ? 'Menyiapkan CSV…' : 'Unduh CSV'}
      </button>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    </div>
  );
}
