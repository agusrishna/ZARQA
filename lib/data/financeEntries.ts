'use client';

import { useQuery } from '@tanstack/react-query';
import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { FinancePeriod } from '@/lib/seller/financePeriod';
import type { FinanceEntry, StoredEntry } from '@/lib/seller/financeEntries';

const entries = () => collection(db, 'zarqa_finance_entries');
export const MAX_ENTRIES = 500;

/** The entry points at an order it cannot belong to; the message is for the person recording it. */
export class EntryOrderError extends Error {}

export function useFinanceEntries(period: FinancePeriod, enabled: boolean) {
  return useQuery({
    queryKey: ['finance-entries', period.from, period.to],
    enabled,
    queryFn: async (): Promise<StoredEntry[]> => {
      const snapshot = await getDocs(query(entries(), where('date', '>=', period.from), where('date', '<=', period.to), orderBy('date', 'desc'), limit(MAX_ENTRIES)));
      return snapshot.docs.map((d) => {
        const { voidedAt, ...data } = d.data();
        return { id: d.id, ...(data as FinanceEntry), voided: voidedAt !== undefined };
      });
    },
  });
}

export async function addFinanceEntry(entry: FinanceEntry, uid: string) {
  if (entry.orderId) {
    const order = await getDoc(doc(db, 'orders', entry.orderId));
    if (!order.exists()) throw new EntryOrderError('Nomor pesanan ini tidak ditemukan.');
    // Its full amount is already taken off the sales total.
    if (entry.kind === 'refund' && order.data().status === 'cancelled') throw new EntryOrderError('Pesanan ini dibatalkan dan sudah dikurangi dari penjualan. Refund-nya tidak perlu dicatat lagi.');
  }
  await addDoc(entries(), { ...entry, createdBy: uid, createdAt: serverTimestamp() });
}

// Entries are never edited or deleted; a wrong one is cancelled and stays visible.
export async function voidFinanceEntry(id: string, uid: string) {
  await updateDoc(doc(entries(), id), { voidedAt: serverTimestamp(), voidedBy: uid });
}
