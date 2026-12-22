'use client';

import { useState } from 'react';
import { ExportTooLargeError, fetchPaidOrdersForExport } from '@/lib/data/finance';
import { toEpochSeconds } from '@/lib/firestoreTime';
import { MAX_EXPORT_ORDERS, financeCsv, financeCsvName, orderUnits } from '@/lib/seller/financeCsv';
import type { FinancePeriod } from '@/lib/seller/financePeriod';

export function FinanceCsvButton({ period }: { period: FinancePeriod }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});

  async function download() {
    setState({ busy: true });
    try {
      const orders = await fetchPaidOrdersForExport(period, MAX_EXPORT_ORDERS);
      const csv = financeCsv(orders.map((order) => ({
        orderId: order.id,
        paidAtSeconds: toEpochSeconds(order.payment.paid_at),
        status: order.status,
        voucherCode: order.voucherCode,
        courier: [order.shipping?.courier, order.shipping?.courier_service].filter(Boolean).join(' '),
        units: orderUnits(order.items),
        subtotal: order.financials.subtotal,
        discount: order.financials.discount ?? 0,
        bundleDiscount: order.financials.bundle_discount ?? 0,
        pointsDiscount: order.financials.points_discount ?? 0,
        shippingFee: order.financials.shipping_fee,
        total: order.financials.total,
        shippingDiscount: order.financials.shipping_discount ?? 0,
        shippingVoucherCode: order.shippingVoucherCode,
        paymentMethod: order.payment.method === 'cod' ? 'cod' : order.payment.channel ?? order.payment.method,
        codFee: order.financials.cod_fee ?? 0,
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
