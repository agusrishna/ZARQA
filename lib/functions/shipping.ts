import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { functions } from '@/lib/firebase/client';

export const resolveShipmentFollowupFn = httpsCallable<
  { orderId: string; action: 'reship' | 'refund'; note: string },
  { result: 'reship' | 'refund' }
>(functions, functionName('resolve_shipment_followup'));

export async function resolveShipmentFollowup(input: { orderId: string; action: 'reship' | 'refund'; note: string }) {
  return (await resolveShipmentFollowupFn(input)).data.result;
}
