import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { functions } from '@/lib/firebase/client';

export const resolveShipmentFollowupFn = httpsCallable<
  { orderId: string; action: 'reship' | 'refund' | 'cancel_cod'; note: string },
  { result: 'reship' | 'refund' | 'cancelled' }
>(functions, functionName('resolve_shipment_followup'));

export type ParcelStockInput = { orderId: string; action: 'restock' | 'no_restock'; items: Array<{ index: number; quantity: number }>; note: string };

const recordReturnedParcelStockFn = httpsCallable<ParcelStockInput, { status: 'restocked' | 'no_restock' }>(
  functions, functionName('record_returned_parcel_stock'));

export async function recordReturnedParcelStock(input: ParcelStockInput) {
  return (await recordReturnedParcelStockFn(input)).data.status;
}

export async function resolveShipmentFollowup(input: { orderId: string; action: 'reship' | 'refund' | 'cancel_cod'; note: string }) {
  return (await resolveShipmentFollowupFn(input)).data.result;
}
