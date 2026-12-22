import { formatRupiah } from '@/lib/format';
import type { Order } from '@/lib/types/order';

// Mirrors functions/services/cod.py. The server applies the rules.
export interface CodSettings { enabled: boolean; maxTotal: number; feePermille: number; blockAfter: number; blockDays: number }

export const COD_DEFAULTS: CodSettings = { enabled: false, maxTotal: 5_000_000, feePermille: 0, blockAfter: 2, blockDays: 60 };
export const COD_LIMITS = { maxTotal: [10_000, 15_000_000], feePermille: [0, 100], blockAfter: [0, 10], blockDays: [1, 365] } as const;
type Numeric = keyof typeof COD_LIMITS;

const fits = (key: Numeric, value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= COD_LIMITS[key][0] && (value as number) <= COD_LIMITS[key][1];

export function cleanCodSettings(data: Record<string, unknown> | undefined): CodSettings {
  const out = { ...COD_DEFAULTS };
  if (typeof data?.enabled === 'boolean') out.enabled = data.enabled;
  for (const key of Object.keys(COD_LIMITS) as Numeric[]) if (fits(key, data?.[key])) out[key] = data![key] as number;
  return out;
}

export const validCodSettings = (s: CodSettings) => (Object.keys(COD_LIMITS) as Numeric[]).every((key) => fits(key, s[key]));

/** Handling fee the buyer pays, rounded up to a whole rupiah. */
export const codFee = (amount: number, settings: CodSettings) => Math.ceil((amount * settings.feePermille) / 1000);

/** Why COD cannot be picked for this checkout, or null when it can. total includes the fee. */
export function codBlocked(settings: CodSettings, checkout: { total: number; preorder: boolean; courierCod: boolean | null }): string | null {
  if (checkout.preorder) return 'Tidak tersedia untuk produk Pre-Order.';
  if (checkout.total > settings.maxTotal) return `Hanya untuk pesanan sampai ${formatRupiah(settings.maxTotal)}.`;
  if (checkout.courierCod === null) return 'Pilih ekspedisi dulu.';
  if (!checkout.courierCod) return 'Ekspedisi ini tidak melayani COD. Pilih yang bertanda COD.';
  return null;
}

type Paid = Pick<Order, 'payment'>;
type Placed = Pick<Order, 'payment' | 'status'>;

export const isCod = (order: Paid) => order.payment?.method === 'cod';

/** Accepted orders that may ship: paid ones, and COD the courier still has to collect. */
export const canShip = (order: Placed) => ['paid', 'cod'].includes(order.payment?.status) && order.status !== 'cancelled';

/** When the shop could start on the order: the payment, or the moment a COD order was placed. */
export const acceptedAt = (order: Paid) => order.payment.paid_at ?? order.payment.confirmed_at;

/** Mirrors cancellable in functions/services/cod.py. */
export function canCancelCod(order: Pick<Order, 'payment' | 'status' | 'shipping'>) {
  const { shipping } = order;
  return order.payment.status === 'cod' && order.status === 'paid' && shipping.status === 'pending'
    && !shipping.biteship_order_id && !shipping.pickup_state && !shipping.previous_shipments?.length;
}
