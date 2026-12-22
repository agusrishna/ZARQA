// Pre-order: the shop makes the product after payment and ships within these
// days. Mirrors functions/services/preorder.py and firestore.rules.
export const PREORDER_MIN_DAYS = 3;
export const PREORDER_MAX_DAYS = 30;
export const PREORDER_DEFAULT_DAYS = 7;
const DAY_SECONDS = 24 * 60 * 60;

/** Days to ship, or 0 for a product that is ready to ship. */
export function preorderDays(product: { preorderDays?: number } | null | undefined): number {
  const days = product?.preorderDays;
  return typeof days === 'number' && Number.isInteger(days) && days >= PREORDER_MIN_DAYS && days <= PREORDER_MAX_DAYS ? days : 0;
}

/** How long the shop has to hand a paid order over; ready stock gets one day. */
export function shipWithinSeconds(order: { preorder_days?: number }): number {
  return Math.max(1, preorderDays({ preorderDays: order.preorder_days })) * DAY_SECONDS;
}
