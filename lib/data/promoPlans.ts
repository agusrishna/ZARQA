'use client';

import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase/client';
import { functionName } from '@/lib/functions/name';
import { parsePromoAi, type PromoAiSettings, type PromoPlan, type PromoRound } from '@/lib/seller/promoPlans';

const settingsRef = doc(db, 'zarqa_settings', 'ai_promo');
const PLANS_SHOWN = 30;

export function usePromoAiSettings(enabled: boolean) {
  const [state, setState] = useState<{ settings?: PromoAiSettings; error?: string }>({});
  useEffect(() => (enabled ? onSnapshot(settingsRef, (snapshot) => setState({ settings: parsePromoAi(snapshot.data()) }),
    () => setState({ error: 'Pengaturan promo otomatis belum dapat dimuat.' })) : undefined), [enabled]);
  return state;
}

export const savePromoAiSettings = (settings: PromoAiSettings) => setDoc(settingsRef, { ...settings, updatedAt: serverTimestamp() });

export function usePromoPlans(enabled: boolean) {
  const [state, setState] = useState<{ plans?: PromoPlan[]; error?: string }>({});
  useEffect(() => (enabled ? onSnapshot(query(collection(db, 'zarqa_promo_plans'), orderBy('startsAt', 'desc'), limit(PLANS_SHOWN)),
    (snapshot) => setState({ plans: snapshot.docs.map((d) => {
      const { startsAt, endsAt, ...data } = d.data() as Omit<PromoPlan, 'id' | 'startsAtMs' | 'endsAtMs'> & { startsAt: Timestamp; endsAt: Timestamp };
      return { ...data, id: d.id, startsAtMs: startsAt.toMillis(), endsAtMs: endsAt.toMillis() };
    }) }), () => setState({ error: 'Daftar promo belum dapat dimuat.' })) : undefined), [enabled]);
  return state;
}

// Reading the whole catalog and asking the AI can take a while.
const assistFn = httpsCallable<Record<string, unknown>, unknown>(functions, functionName('ai_assist'), { timeout: 60_000 });
export const planPromo = (round: PromoRound) => assistFn({ kind: 'promo_plan', round });
export const applyPromo = (planId: string, skip: string[]) => assistFn({ kind: 'promo_apply', planId, skip });
export const dismissPromo = (planId: string) => assistFn({ kind: 'promo_dismiss', planId });
