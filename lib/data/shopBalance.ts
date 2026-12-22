'use client';

import { useQuery } from '@tanstack/react-query';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { cleanBalanceStart, type BalanceStart } from '@/lib/seller/shopBalance';

const startRef = () => doc(db, 'zarqa_settings', 'balance');

/** null when nobody has set the starting balance yet. */
export function useBalanceStart(enabled: boolean) {
  return useQuery({ queryKey: ['balance-start'], enabled, queryFn: async () => cleanBalanceStart((await getDoc(startRef())).data()) });
}

export const saveBalanceStart = (start: BalanceStart, uid: string) =>
  setDoc(startRef(), { ...start, updatedBy: uid, updatedAt: serverTimestamp() });
