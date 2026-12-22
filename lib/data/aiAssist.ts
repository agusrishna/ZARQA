'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase/client';
import { functionName } from '@/lib/functions/name';
import { HELP_TOPICS } from '@/lib/seller/help';

const settingsRef = doc(db, 'zarqa_settings', 'ai');
const assistFn = httpsCallable<Record<string, unknown>, { text: string; topic?: string }>(functions, functionName('ai_assist'), { timeout: 30_000 });

/** undefined while loading. */
export function useAiEnabled() {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => onSnapshot(settingsRef, (snapshot) => setEnabled(snapshot.get('enabled') === true), () => setEnabled(false)), []);
  return { enabled };
}

export const saveAiEnabled = (enabled: boolean) => setDoc(settingsRef, { enabled, updatedAt: serverTimestamp() });

/** A draft for staff to read and change; nothing is sent. */
export async function askReplyDraft(buyerId: string, orderId?: string) {
  return (await assistFn({ kind: 'reply', buyerId, ...(orderId ? { orderId } : {}) })).data.text;
}

export async function askGuide(question: string) {
  return (await assistFn({ kind: 'guide', question, guides: HELP_TOPICS.map(({ id, question: q, answer }) => ({ id, question: q, answer })) })).data;
}

/** The server's own words for a refusal staff can act on. */
export function aiErrorText(cause: unknown, fallback = 'Konsep belum bisa dibuat. Coba lagi.') {
  const { code, message } = (cause ?? {}) as { code?: string; message?: string };
  return (code === 'functions/failed-precondition' || code === 'functions/unavailable') && message ? message : fallback;
}
