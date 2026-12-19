'use client';

import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { submitCheckout } from './checkout-request';
import { auth, functions } from '@/lib/firebase/client';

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
>(functions, functionName('calculate_shipping'));

export async function calculateShipping(items: CheckoutItemInput[], destinationDistrictId: string) {
  const res = await calculateShippingFn({ items, destination_district_id: destinationDistrictId });
  return res.data.couriers;
}

export interface AreaOption {
  id: string;
  name: string;
  province: string;
  city: string;
  district: string;
  postal_code: string;
}

const searchAreasFn = httpsCallable<{ query: string }, { areas: AreaOption[] }>(
  functions,
  functionName('search_areas')
);

export async function searchAreas(query: string) {
  const res = await searchAreasFn({ query });
  return res.data.areas;
}

const checkoutPaymentFn = httpsCallable<
  {
    items: CheckoutItemInput[];
    shipping: { customer_name: string; phone: string; address: CheckoutAddress };
    courier: CourierOption;
    destination_district_id: string;
    requestId: string;
    expectedTotal: number;
    voucherCode?: string | null;
  },
  { orderId: string; snap_token: string }
>(functions, functionName('checkout_payment'));

export async function checkoutPayment(
  items: CheckoutItemInput[],
  shipping: { customer_name: string; phone: string; address: CheckoutAddress },
  courier: CourierOption,
  expectedTotal: number,
  voucherCode?: string
) {
  if (!auth.currentUser) throw new Error('Silakan masuk terlebih dahulu.');
  // The server compares this quoted price with a fresh provider rate.
  const res = await submitCheckout(auth.currentUser.uid, {
    items, shipping, courier, expectedTotal, destination_district_id: shipping.address.district_id,
    voucherCode: voucherCode ?? null,
  }, checkoutPaymentFn);
  return res.data;
}

type PickupResult = { orderId: string; waybill_number: string };
type PickupResponse = {
  results: PickupResult[];
  issues?: Array<{ orderId: string; code: string }>;
};

const biteshipRequestPickupFn = httpsCallable<{ orderIds: string[] }, PickupResponse>(
  functions,
  functionName('biteship_request_pickup')
);

export async function biteshipRequestPickup(orderIds: string[]) {
  const results: PickupResult[] = [];
  let issueCount = 0;
  // Keep sequential provider work within the callable client's timeout.
  for (let start = 0; start < orderIds.length; start += 3) {
    const { data } = await biteshipRequestPickupFn({ orderIds: orderIds.slice(start, start + 3) });
    results.push(...data.results);
    issueCount += data.issues?.length ?? 0;
  }
  if (issueCount > 0) {
    throw new Error(`Periksa status pickup untuk ${issueCount} pesanan sebelum mencoba kembali.`);
  }
  return results;
}

const completeOrderFn = httpsCallable<{ orderId: string }, { ok: boolean }>(functions, functionName('complete_order'));

export async function completeOrder(orderId: string) {
  const res = await completeOrderFn({ orderId });
  return res.data;
}

const setUserRoleFn = httpsCallable<{ uid: string; role: string }, { ok: boolean }>(functions, functionName('set_user_role'));

export async function setUserRole(uid: string, role: string) {
  const res = await setUserRoleFn({ uid, role });
  return res.data;
}
