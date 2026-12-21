// Dead stock: products with units on the shelf and no paid sale for a while. Pure, for tests.

export const DEAD_WINDOWS = [30, 60, 90] as const;
export type DeadWindow = (typeof DEAD_WINDOWS)[number];

export interface SaleOrder {
  status: string;
  paidAtSeconds?: number;
  items: { productId: string; quantity: number }[];
}

export interface StockProduct {
  id: string;
  name: string;
  price: number;
  createdAtSeconds?: number;
  variants: { stock: number }[];
}

// Last paid sale per product. Cancelled orders do not count as sales.
export function lastSales(orders: SaleOrder[]) {
  const last: Record<string, number> = {};
  for (const order of orders) {
    if (order.status === 'cancelled' || !order.paidAtSeconds) continue;
    for (const item of order.items) {
      if (!item.productId || !(item.quantity > 0)) continue;
      last[item.productId] = Math.max(last[item.productId] ?? 0, order.paidAtSeconds);
    }
  }
  return last;
}

export interface DeadProduct { id: string; name: string; units: number; price: number; lastSoldSeconds?: number; daysIdle: number | null }

// Products older than the window, with stock, and no sale inside it; most units first.
// daysIdle is null when the product has no sale in the loaded history at all.
export function deadStock(products: StockProduct[], last: Record<string, number>, nowSeconds: number, days: number): DeadProduct[] {
  const cutoff = nowSeconds - days * 86400;
  return products.flatMap((product) => {
    const units = product.variants.reduce((sum, v) => sum + (Number.isInteger(v.stock) && v.stock > 0 ? v.stock : 0), 0);
    if (units === 0) return [];
    if (product.createdAtSeconds && product.createdAtSeconds > cutoff) return [];
    const sold = last[product.id];
    if (sold && sold >= cutoff) return [];
    return [{ id: product.id, name: product.name, units, price: product.price, lastSoldSeconds: sold,
      daysIdle: sold ? Math.floor((nowSeconds - sold) / 86400) : null }];
  }).sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, 'id'));
}

// Units times HPP; products without a recorded cost are counted separately.
export function tiedUpValue(products: DeadProduct[], costs: Record<string, number>) {
  let value = 0;
  let missing = 0;
  for (const product of products) {
    if (costs[product.id] > 0) value += product.units * costs[product.id];
    else missing += 1;
  }
  return { value, missing };
}
