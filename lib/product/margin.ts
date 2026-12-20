// Warnings for promo prices below cost (HPP). Pure, so tests run anywhere.
// They warn rather than block: selling below cost can be a deliberate clearance.
import { formatRupiah } from '@/lib/format';

// A flash price under the product's cost. hpp 0 means no cost is recorded.
export function flashBelowCost(price: number, hpp: number): string | null {
  if (!(hpp > 0) || !Number.isSafeInteger(price) || price <= 0 || price >= hpp) return null;
  return `Harga flash di bawah HPP ${formatRupiah(hpp)}: rugi ${formatRupiah(hpp - price)} per unit.`;
}

// A bundle whose set price after the saving is under the set's cost.
// Products without a recorded cost are named so the owner knows the check is partial.
export function bundleBelowCost(productIds: string[], prices: Record<string, number>, costs: Record<string, number>, saving: number) {
  if (productIds.length < 2 || !Number.isSafeInteger(saving) || saving <= 0) return null;
  const missing = productIds.filter((id) => !(costs[id] > 0));
  const setPrice = productIds.reduce((sum, id) => sum + (prices[id] ?? 0), 0);
  const setCost = productIds.reduce((sum, id) => sum + (costs[id] > 0 ? costs[id] : 0), 0);
  const loss = setCost - (setPrice - saving);
  return {
    loss: loss > 0 ? loss : 0,
    missing,
    text: loss > 0 ? `Harga paket setelah potongan di bawah HPP: rugi ${formatRupiah(loss)} per paket.` : null,
  };
}
