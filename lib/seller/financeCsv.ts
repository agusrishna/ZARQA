import type { FinancePeriod } from '@/lib/seller/financePeriod';

// Exports stop here; longer periods should be split.
export const MAX_EXPORT_ORDERS = 5000;

export interface FinanceCsvRow {
  orderId: string;
  paidAtSeconds?: number;
  status: string;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
}

const HEADER = ['order_id', 'paid_at_wib', 'status', 'subtotal', 'discount', 'shipping_fee', 'total'];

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
      amountCell(row.subtotal),
      amountCell(row.discount),
      amountCell(row.shippingFee),
      amountCell(row.total),
    ].join(','));
  }
  // BOM so spreadsheet apps read UTF-8; CRLF per RFC 4180.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function financeCsvName(period: FinancePeriod) {
  return `zarqa-keuangan-${period.from}_${period.to}.csv`;
}
