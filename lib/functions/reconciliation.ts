import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { functions } from '@/lib/firebase/client';
import type { ReconciliationAction } from '@/lib/types/reconciliation';

type Input = { recordId: string; action: ReconciliationAction; note: string };

export const resolvePaymentReconciliationFn = httpsCallable<Input, { result: ReconciliationAction }>(
  functions,
  functionName('resolve_payment_reconciliation'),
);

export async function resolvePaymentReconciliation(input: Input) {
  return (await resolvePaymentReconciliationFn(input)).data.result;
}
