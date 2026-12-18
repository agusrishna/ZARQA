'use client';

import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase/client';

export interface CourierOption {
  courier_code: string;
  courier_name: string;
  courier_service_code: string;
  courier_service_name: string;
  price: number;
  duration: string;
}

export interface CheckoutItemInput {
  productId: string;
  sku: string;
  quantity: number;
}

export interface CheckoutAddress {
  province: string;
  city: string;
  district: string;
  district_id: string;
  postalCode: string;
  detail: string;
}

const calculateShippingFn = httpsCallable<
  { items: CheckoutItemInput[]; destination_district_id: string },
  { couriers: CourierOption[] }
>(functions, 'calculate_shipping');

export async function calculateShipping(items: CheckoutItemInput[], destinationDistrictId: string) {
  const res = await calculateShippingFn({ items, destination_district_id: destinationDistrictId });
  return res.data.couriers;
}

const checkoutPaymentFn = httpsCallable<
  {
    items: CheckoutItemInput[];
    shipping: { customer_name: string; phone: string; address: CheckoutAddress };
    courier: CourierOption;
    voucherCode?: string;
  },
  { orderId: string; snap_token: string }
>(functions, 'checkout_payment');

export async function checkoutPayment(
  items: CheckoutItemInput[],
  shipping: { customer_name: string; phone: string; address: CheckoutAddress },
  courier: CourierOption,
  voucherCode?: string
) {
  // The price is never sent from the client — the server re-fetches it from
  // Biteship inside the checkout transaction (see checkout_service.validate_courier).
  const res = await checkoutPaymentFn({
    items,
    shipping: { ...shipping, district_id: shipping.address.district_id },
    courier: { courier_code: courier.courier_code, courier_service_code: courier.courier_service_code },
    voucherCode,
  });
  return res.data;
}

const biteshipRequestPickupFn = httpsCallable<{ orderIds: string[] }, { results: Array<{ orderId: string; waybill_number: string }> }>(
  functions,
  'biteship_request_pickup'
);

export async function biteshipRequestPickup(orderIds: string[]) {
  const res = await biteshipRequestPickupFn({ orderIds });
  return res.data.results;
}

const completeOrderFn = httpsCallable<{ orderId: string }, { ok: boolean }>(functions, 'complete_order');

export async function completeOrder(orderId: string) {
  const res = await completeOrderFn({ orderId });
  return res.data;
}

const setUserRoleFn = httpsCallable<{ uid: string; role: string }, { ok: boolean }>(functions, 'set_user_role');

export async function setUserRole(uid: string, role: string) {
  const res = await setUserRoleFn({ uid, role });
  return res.data;
}
