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
