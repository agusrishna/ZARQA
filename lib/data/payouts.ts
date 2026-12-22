'use client';

import { useQuery } from '@tanstack/react-query';
import { addDoc, collection, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { FinancePeriod } from '@/lib/seller/financePeriod';
import type { Payout, PayoutEntry } from '@/lib/seller/payouts';

const payouts = () => collection(db, 'zarqa_payouts');
export const MAX_PAYOUTS = 500;

export class DuplicatePayoutError extends Error {}

export function usePayouts(period: FinancePeriod, enabled: boolean) {
  return useQuery({
    queryKey: ['payouts', period.from, period.to],
    enabled,
    queryFn: async (): Promise<Payout[]> => {
      const snapshot = await getDocs(query(payouts(), where('date', '>=', period.from), where('date', '<=', period.to), orderBy('date', 'desc'), limit(MAX_PAYOUTS)));
      return snapshot.docs.map((d) => {
        const { voidedAt, ...data } = d.data();
        return { id: d.id, ...(data as PayoutEntry & { createdBy: string }), voided: voidedAt !== undefined };
      });
    },
  });
}

export async function addPayout(entry: PayoutEntry, uid: string) {
  const same = await getDocs(query(payouts(), where('reference', '==', entry.reference), limit(20)));
  if (same.docs.some((d) => d.data().voidedAt === undefined)) throw new DuplicatePayoutError();
  await addDoc(payouts(), { ...entry, createdBy: uid, createdAt: serverTimestamp() });
}

// Entries are never edited or deleted; a wrong one is cancelled and stays visible.
export async function voidPayout(id: string, uid: string) {
  await updateDoc(doc(payouts(), id), { voidedAt: serverTimestamp(), voidedBy: uid });
}
