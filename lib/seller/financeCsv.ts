import type { FinancePeriod } from '@/lib/seller/financePeriod';

// Exports stop here; longer periods should be split.
export const MAX_EXPORT_ORDERS = 5000;

export interface FinanceCsvRow {
  orderId: string;
  paidAtSeconds?: number;
  status: string;
  voucherCode?: string;
  courier?: string;
  units: number;
  subtotal: number;
  discount: number;
  bundleDiscount: number;
  pointsDiscount: number;
  shippingFee: number;
  shippingDiscount?: number;
  shippingVoucherCode?: string;
  paymentMethod?: string;
  codFee?: number;
  total: number;
}

const HEADER = ['order_id', 'paid_at_wib', 'status', 'voucher_code', 'courier', 'units', 'subtotal', 'discount',
  'bundle_discount', 'points_discount', 'shipping_fee', 'total', 'shipping_discount', 'shipping_voucher_code',
  'payment_method', 'cod_fee'];

// Quote every text cell and defuse spreadsheet formulas (=, +, -, @, tab, CR).
function textCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function amountCell(value: number) {
  return Number.isInteger(value) ? String(value) : '0';
}

// 2026-12-19 23:59:00 in Jakarta time, readable by spreadsheets.
export function wibTimestamp(seconds: number) {
  return new Date((seconds + 7 * 60 * 60) * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

export function financeCsv(rows: FinanceCsvRow[]) {
  const lines = [HEADER.join(',')];
  for (const row of rows) {
    lines.push([
      textCell(row.orderId),
      textCell(row.paidAtSeconds ? wibTimestamp(row.paidAtSeconds) : ''),
      textCell(row.status),
      textCell(row.voucherCode ?? ''),
      textCell(row.courier ?? ''),
      amountCell(row.units),
      amountCell(row.subtotal),
      amountCell(row.discount),
      amountCell(row.bundleDiscount),
      amountCell(row.pointsDiscount),
      amountCell(row.shippingFee),
      amountCell(row.total),
      amountCell(row.shippingDiscount ?? 0),
      textCell(row.shippingVoucherCode ?? ''),
      textCell(row.paymentMethod ?? ''),
      amountCell(row.codFee ?? 0),
    ].join(','));
  }
  // BOM so spreadsheet apps read UTF-8; CRLF per RFC 4180.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// Units across the order's lines; malformed quantities count as zero.
export function orderUnits(items: Array<{ quantity?: unknown }> | undefined) {
  return (items ?? []).reduce((sum, item) => sum + (Number.isInteger(item.quantity) && (item.quantity as number) > 0 ? item.quantity as number : 0), 0);
}

export function financeCsvName(period: FinancePeriod) {
  return `zarqa-keuangan-${period.from}_${period.to}.csv`;
}
