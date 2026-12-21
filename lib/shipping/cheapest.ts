import type { CourierOption } from '@/lib/functions/callable';

/** The cheapest rate, preselected like Shopee does; ties go to the earlier option. */
export function cheapestCourier(options: CourierOption[]): CourierOption | null {
  let best: CourierOption | null = null;
  for (const option of options) {
    if (Number.isFinite(option.price) && option.price >= 0 && (!best || option.price < best.price)) best = option;
  }
  return best;
}
