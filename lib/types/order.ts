import type { FirestoreTime } from '@/lib/firestoreTime';
import type { ReturnSummary } from './returns';

// `cod` is an accepted cash-on-delivery order; delivery turns it into `paid`.
export type PaymentStatus = 'pending' | 'cod' | 'paid' | 'expired' | 'failed' | 'refunded';
export type ShippingStatus =
  | 'pending'
  | 'ready_to_ship'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';
export type OrderStatus =
  | 'awaiting_payment'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  price_at_purchase: number;
  image: string;
  preorder_days?: number;
}

export interface OrderAddress {
  province: string;
  city: string;
  district: string;
  district_id: string;
  postalCode: string;
  detail: string;
  latitude?: number;
  longitude?: number;
}

export interface OrderRefund {
  // `queued` waits for Midtrans, `manual` for a bank transfer by staff.
  status: 'queued' | 'manual' | 'sent';
  amount: number;
  source: 'return' | 'shipment';
  manual_reason?: 'unsupported' | 'disabled' | 'mismatch' | 'rejected';
  method?: 'midtrans' | 'transfer';
  reference?: string;
  // Seconds.
  requested_at: number;
  sent_at?: number;
}

export interface Order {
  id: string;
  userId: string;
  items: OrderItem[];
  // Upper-case code of the voucher used at checkout, if any.
  voucherCode?: string;
  shippingVoucherCode?: string;
  productIds: string[];
  // Set when an item is pre-order; days is the longest period among the items.
  preorder?: true;
  preorder_days?: number;
  financials: {
    subtotal: number;
    shipping_fee: number;
    discount?: number;
    // Shipping voucher, taken off the shipping fee.
    shipping_discount?: number;
    // Bundle savings, taken before the voucher.
    bundle_discount?: number;
    // Loyalty points redeemed, in rupiah, taken after the voucher.
    points_discount?: number;
    // Handling fee of a cash-on-delivery order.
    cod_fee?: number;
    total: number;
  };
  shipping: {
    courier: string;
    courier_service: string;
    biteship_order_id?: string;
    waybill_number?: string;
    pickup_state?: 'requesting' | 'review' | 'booked';
    pickup_started_at?: unknown;
    // Biteship's code when it refused the last pickup request; nothing was booked.
    pickup_error?: number;
    // Seconds. When the scheduler calls the driver of an instant order.
    auto_pickup_at?: number;
    status: ShippingStatus;
    provider_status?: string;
    // Status changes ZARQA observed, oldest first; `at` is in seconds.
    history?: Array<{ status: ShippingStatus; provider_status: string; at: number }>;
    // Owner decision after a failed or returned shipment; `at` is in seconds.
    followup?: { action: 'reship' | 'refund'; note: string; by: string; at: number };
    // Seconds. After auto_complete_at the scheduler completes the order.
    delivered_at?: number;
    auto_complete_at?: number;
    parcel_stock?: 'restocked' | 'no_restock';
    // Set when the order ships from an extra warehouse.
    origin?: { id: string; name: string; originName: string; originPhone: string; originAreaLabel: string };
    previous_shipments?: Array<{ biteship_order_id: string; waybill_number: string; provider_status: string; closed_at: number }>;
    customer_name: string;
    phone: string;
    address: OrderAddress;
  };
  payment: {
    method: 'midtrans' | 'cod';
    transaction_id?: string;
    snap_token?: string;
    // The channel chosen at checkout (see lib/payment/channels.ts).
    channel?: string;
    // How to pay a pending order, copied from Midtrans by the server.
    instructions?: PaymentInstructions;
    // Midtrans order id of the current bill: "<order id>-<n>" after a method change.
    provider_order_id?: string;
    attempt?: number;
    status: PaymentStatus;
    // Server timestamp; read it with toEpochSeconds.
    paid_at?: FirestoreTime;
    // When a COD order was placed.
    confirmed_at?: FirestoreTime;
  };
  status: OrderStatus;
  return_request?: ReturnSummary;
  refund?: OrderRefund;
  // Set when the buyer cancelled before paying, or either side cancelled a COD order before shipping.
  cancellation?: { by: 'buyer' | 'seller'; reason: string; at?: FirestoreTime };
  reservation_expires_at?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PaymentInstructions {
  payment_type?: string;
  bank?: string;
  va_number?: string;
  bill_key?: string;
  biller_code?: string;
  payment_code?: string;
  store?: string;
  // Jakarta time, "YYYY-MM-DD HH:mm:ss".
  expiry_time?: string;
  // QRIS / GoPay QR payload, drawn on the page.
  qr_string?: string;
  // Opens the e-wallet app (GoPay, ShopeePay).
  deeplink?: string;
}

export interface OrderInternalFinancials {
  hpp_at_purchase_total: number;
  net_profit: number;
  item_costs: Array<{ sku: string; hpp_at_purchase: number }>;
  createdAt: number;
}
