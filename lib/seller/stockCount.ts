// Pure helpers for the stock count form. No Firebase imports, so tests run anywhere.

export const MAX_COUNT_UNITS = 100_000;

export interface CountVariant { sku: string; size: string; color: string; stock: number; reserved: number }

export interface CountPreview {
  counts: { sku: string; counted: number }[];
  changes: { sku: string; before: number; counted: number; difference: number }[];
  error?: string;
}

// Entered text per SKU → what the callable will receive and the changes it should make.
// Empty fields are not counted.
export function previewCount(variants: CountVariant[], entered: Record<string, string>): CountPreview {
  const counts: CountPreview['counts'] = [];
  const changes: CountPreview['changes'] = [];
  for (const variant of variants) {
    const text = (entered[variant.sku] ?? '').trim();
    if (!text) continue;
    const counted = Number(text);
    if (!/^\d+$/.test(text) || counted > MAX_COUNT_UNITS) {
      return { counts, changes, error: `Hitungan ${variant.sku} harus angka bulat 0–${MAX_COUNT_UNITS}.` };
    }
    if (counted < variant.reserved) {
      return { counts, changes, error: `Hitungan ${variant.sku} (${counted}) lebih kecil dari unit yang sudah dipesan (${variant.reserved}).` };
    }
    counts.push({ sku: variant.sku, counted });
    if (counted !== variant.stock) changes.push({ sku: variant.sku, before: variant.stock, counted, difference: counted - variant.stock });
  }
  return { counts, changes };
}

export interface CountRecord {
  id: string;
  productId: string;
  productName: string;
  createdAtSeconds?: number;
  actorUid: string;
  note: string;
  counted: number;
  lines: { sku: string; before: number; counted: number; difference: number }[];
}

// Net units added (+) or written off (-) by a count.
export function netDifference(record: Pick<CountRecord, 'lines'>) {
  return record.lines.reduce((sum, line) => sum + (Number.isInteger(line.difference) ? line.difference : 0), 0);
}

function textCell(value: string) {
  // Quote every text cell and defuse spreadsheet formulas (=, +, -, @, tab, CR).
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function wib(seconds: number) {
  return new Date((seconds + 7 * 60 * 60) * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

// One row per changed SKU; a count where everything matched gets one row without a SKU.
export function stockCountCsv(records: CountRecord[]) {
  const lines = ['counted_at_wib,product_id,product,counter_uid,note,sku,system_before,counted,difference'];
  for (const record of records) {
    const head = [textCell(record.createdAtSeconds ? wib(record.createdAtSeconds) : ''), textCell(record.productId),
      textCell(record.productName), textCell(record.actorUid), textCell(record.note)];
    const changes = record.lines.length ? record.lines : [null];
    for (const line of changes) {
      lines.push([...head, textCell(line?.sku ?? ''), line ? String(line.before) : '', line ? String(line.counted) : '',
        line ? String(line.difference) : '0'].join(','));
    }
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// Which products to count first. A product never counted, long uncounted, selling well or
// nearly out drifts the most from the shelf, so it ranks higher. Pure, for tests.
export const SUGGEST_LOW_AVAILABLE = 3;
export const SUGGEST_STALE_DAYS = 30;

export interface SuggestProduct {
  id: string;
  name: string;
  soldCount: number;
  lastCountSeconds?: number;
  variants: { stock: number; reserved: number }[];
}

export function countSuggestions(products: SuggestProduct[], nowSeconds: number, top = 10) {
  const ranked = products.map((product) => {
    const reasons: string[] = [];
    let score = 0;
    const days = product.lastCountSeconds ? Math.floor((nowSeconds - product.lastCountSeconds) / 86400) : null;
    if (days === null) { score += 100; reasons.push('Belum pernah dihitung'); }
    else if (days >= SUGGEST_STALE_DAYS) { score += Math.min(days, 90); reasons.push(`Terakhir dihitung ${days} hari lalu`); }
    const units = product.variants.reduce((sum, v) => sum + (Number.isFinite(v.stock) ? v.stock : 0), 0);
    if (units > 0 && product.variants.some((v) => v.stock - v.reserved <= SUGGEST_LOW_AVAILABLE)) { score += 20; reasons.push('Ada varian hampir habis'); }
    if (product.soldCount >= 20) { score += Math.min(product.soldCount, 100) / 5; reasons.push(`Laku ${product.soldCount} unit`); }
    return { id: product.id, name: product.name, score, reasons, units };
  });
  // Products with nothing on the shelf and a recent count need no visit.
  return ranked.filter((p) => p.reasons.length > 0 && p.units > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'id'))
    .slice(0, top);
}
