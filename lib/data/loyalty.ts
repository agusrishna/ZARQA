'use client';

import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query, type Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { cleanLoyaltySettings, LOYALTY_DEFAULTS, type LoyaltySettings } from '@/lib/loyalty/points';

export function useLoyaltySettings() {
  const [settings, setSettings] = useState<LoyaltySettings | null>(null);
  useEffect(() => onSnapshot(doc(db, 'zarqa_settings', 'loyalty'),
    (snap) => setSettings(cleanLoyaltySettings(snap.data())), () => setSettings(LOYALTY_DEFAULTS)), []);
  return settings;
}

export function usePointBalance(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; balance?: number }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, 'zarqa_loyalty', uid), (snap) => {
      const balance = snap.get('balance');
      setState({ uid, balance: Number.isSafeInteger(balance) && balance > 0 ? balance : 0 });
    }, () => setState({ uid, balance: 0 }));
  }, [uid]);
  return state.uid === uid ? state.balance : undefined;
}

export interface LedgerEntry { id: string; delta: number; reason: string; orderId?: string; createdAt?: Timestamp }

export function usePointLedger(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; rows?: LedgerEntry[] }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(query(collection(db, 'zarqa_loyalty', uid, 'ledger'), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => setState({ uid, rows: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerEntry, 'id'>) })) }),
      () => setState({ uid, rows: [] }));
  }, [uid]);
  return state.uid === uid ? state.rows : undefined;
}
