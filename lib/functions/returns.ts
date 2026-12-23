import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { functions } from '@/lib/firebase/client';

type OrderRef = { orderId: string };
type Note = { note: string };

export const submitReturn = httpsCallable<OrderRef & {
  reason: string; reasonCode: string; items: Array<{ index: number; quantity: number }>; photos: string[];
}>(functions, functionName('submit_return_request'));
export const reviewReturn = httpsCallable<OrderRef & {
  decision: 'approved' | 'declined' | 'offered'; decisionNote: string; amount?: number;
}>(functions, functionName('review_return_request'));
export const advanceReturn = httpsCallable<OrderRef & (
  | { action: 'ship'; courier: string; waybill: string }
  | { action: 'receive' }
  | { action: 'accept_offer' }
  | { action: 'decline_offer' }
  | { action: 'appeal'; note: string; photos: string[] }
  | { action: 'inspect'; result: 'checked' | 'needs_review'; inspectionNote: string }
)>(functions, functionName('advance_return_request'));
export const resolveReturn = httpsCallable<OrderRef & (
  | ({ action: 'draft'; amount: number } & Note)
  | ({ action: 'refund'; amount: number } & Note)
  | { action: 'refund_sent'; reference: string }
  | { action: 'refund_retry' }
  | { action: 'withdraw'; revision: number }
  | ({ action: 'close' } & Note)
  | ({ action: 'appeal_grant'; amount: number } & Note)
  | ({ action: 'appeal_reject' } & Note)
)>(functions, functionName('resolve_return_request'));
export const recordReturnInventory = httpsCallable<OrderRef & Note & {
  action: 'restock' | 'no_restock';
  items: Array<{ index: number; quantity: number }>;
}>(functions, functionName('record_return_inventory'));
