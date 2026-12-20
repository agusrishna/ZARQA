// Pure helpers for the low-stock report. No Firebase imports, so tests run anywhere.

export const DEFAULT_LOW_STOCK = 3;
export const MAX_LOW_STOCK = 50;
export const SALES_DAYS = 30;

export interface LowStockAlert {
  productId: string;
  name: string;
  variants: { sku: string; size: string; color: string; available: number }[];
  sales30?: Record<string, number>;
}

export interface LowStockRow {
  productId: string;
  name: string;
  sku: string;
  label: string;
  available: number;
  // Undefined until the variant's sales were counted.
  sold?: number;
}

// The threshold as Functions read it: whole numbers 0–50, else the default.
export function cleanThreshold(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_LOW_STOCK ? value : DEFAULT_LOW_STOCK;
}

// What sells most comes first; among equals, what is closest to running out.
export function rankLowStock(alerts: LowStockAlert[]): LowStockRow[] {
  const rows = alerts.flatMap((alert) => alert.variants.map((variant) => ({
    productId: alert.productId,
    name: alert.name || alert.productId,
    sku: variant.sku,
    label: [variant.color, variant.size].filter(Boolean).join(' ') || variant.sku,
    available: variant.available,
    sold: alert.sales30 ? alert.sales30[variant.sku] ?? 0 : undefined,
  })));
  return rows.sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0) || a.available - b.available
    || a.name.localeCompare(b.name, 'id') || a.sku.localeCompare(b.sku));
}

// Days until a variant runs out at its recent pace; undefined without sales.
export function daysLeft(available: number, sold: number | undefined) {
  if (!sold) return undefined;
  return Math.floor(available / (sold / SALES_DAYS));
}
