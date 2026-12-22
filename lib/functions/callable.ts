'use client';

import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { submitCheckout } from './checkout-request';
import { auth, functions } from '@/lib/firebase/client';
import { processPickupBatch, type PickupResponse } from '@/lib/shipping/pickupBatch';
import type { Point } from '@/lib/shipping/point';
import { currentTouch, type Touch } from '@/lib/analytics/attribution';

export interface CourierOption {
  courier_code: string;
  courier_name: string;
  courier_service_code: string;
  courier_service_name: string;
  price: number;
  duration: string;
  available_for_cash_on_delivery?: boolean;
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
  latitude?: number;
  longitude?: number;
}

const calculateShippingFn = httpsCallable<
  { items: CheckoutItemInput[]; destination_district_id: string; destination_point?: Point },
  { couriers: CourierOption[]; needsPoint?: boolean }
>(functions, functionName('calculate_shipping'));

/** needsPoint: the shop offers instant couriers, but this address has no coordinates yet. */
export async function calculateShipping(items: CheckoutItemInput[], destinationDistrictId: string, point: Point | null) {
  const res = await calculateShippingFn({ items, destination_district_id: destinationDistrictId, ...(point ? { destination_point: point } : {}) });
  return res.data;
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
    shippingVoucherCode?: string;
    paymentChannel?: string;
    attribution?: Touch | null;
  },
  { orderId: string; snap_token: string | null }
>(functions, functionName('checkout_payment'));

export async function checkoutPayment(
  items: CheckoutItemInput[],
  shipping: { customer_name: string; phone: string; address: CheckoutAddress },
  courier: CourierOption,
  expectedTotal: number,
  voucherCode?: string,
  points?: number,
  paymentChannel?: string,
  shippingVoucherCode?: string
) {
  if (!auth.currentUser) throw new Error('Silakan masuk terlebih dahulu.');
  // The server compares this quoted price with a fresh provider rate.
  const res = await submitCheckout(auth.currentUser.uid, {
    items, shipping, courier, expectedTotal, destination_district_id: shipping.address.district_id,
    voucherCode: voucherCode ?? null,
    ...(points ? { points } : {}),
    ...(shippingVoucherCode ? { shippingVoucherCode } : {}),
    // A COD order is a different order from a prepaid one, never a retry of it.
    ...(paymentChannel === 'cod' ? { cod: true } : {}),
  // The touch and the payment channel are left out of the retry key: a new touch never
  // makes a second order, and picking another channel after Midtrans rejected one pays
  // for the same order.
  }, (request) => checkoutPaymentFn({
    ...request, attribution: currentTouch(), ...(paymentChannel ? { paymentChannel } : {}),
  }));
  return res.data;
}

const refreshPaymentStatusFn = httpsCallable<{ orderId: string }, { result: string }>(
  functions, functionName('refresh_payment_status')
);

/** Asks the server to check Midtrans for one of the buyer's pending orders. */
export async function refreshPaymentStatus(orderId: string) {
  return (await refreshPaymentStatusFn({ orderId })).data.result;
}

const changePaymentMethodFn = httpsCallable<{ orderId: string; channel: string }, { result: 'started' | 'paid' }>(
  functions, functionName('change_payment_method')
);

/** Closes the order's current bill and opens one on another channel. */
export async function changePaymentMethod(orderId: string, channel: string) {
  return (await changePaymentMethodFn({ orderId, channel })).data.result;
}

const cancelUnpaidOrderFn = httpsCallable<{ orderId: string; reason: string }, { result: 'cancelled' | 'paid' }>(
  functions, functionName('cancel_unpaid_order')
);

/** Cancels an order the buyer has not paid; the server checks Midtrans first. */
export async function cancelUnpaidOrder(orderId: string, reason: string) {
  return (await cancelUnpaidOrderFn({ orderId, reason })).data.result;
}

const biteshipRequestPickupFn = httpsCallable<{ orderIds: string[] }, PickupResponse>(
  functions,
  functionName('biteship_request_pickup')
);

export async function biteshipRequestPickup(orderIds: string[]) {
  // Keep sequential provider work within the callable client's timeout.
  return processPickupBatch(orderIds, async (chunk) => (await biteshipRequestPickupFn({ orderIds: chunk })).data);
}

const completeOrderFn = httpsCallable<{ orderId: string }, { ok: boolean }>(functions, functionName('complete_order'));

export async function completeOrder(orderId: string) {
  const res = await completeOrderFn({ orderId });
  return res.data;
}

const setUserRoleFn = httpsCallable<{ uid: string; roles: string[] }, { ok: boolean }>(functions, functionName('set_user_role'));

export async function setUserRoles(uid: string, roles: string[]) {
  const res = await setUserRoleFn({ uid, roles });
  return res.data;
}

const createStaffAccountFn = httpsCallable<
  { email: string; displayName: string; roles: string[] },
  { ok: boolean; uid: string; setupLink: string }
>(functions, functionName('create_staff_account'));

export async function createStaffAccount(email: string, displayName: string, roles: string[]) {
  return (await createStaffAccountFn({ email, displayName, roles })).data;
}
