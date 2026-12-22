'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, doc, documentId, getCountFromServer, getDocs, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ANSWER_WINDOW_MS, RATE_DAYS, answerRate, type ChatDay } from '@/lib/chat/answerRate';
import { parseChatSettings, type ChatSettings } from '@/lib/chat/settings';

const settingsRef = doc(db, 'zarqa_settings', 'chat');

/** undefined while loading, null when the shop has not set up its chat. */
export function useChatSettings() {
  const [state, setState] = useState<{ settings?: ChatSettings | null; error?: string }>({});
  useEffect(() => onSnapshot(settingsRef,
    (snapshot) => setState({ settings: parseChatSettings(snapshot.data()) }),
    () => setState({ settings: null, error: 'Pengaturan chat belum dapat dimuat.' })), []);
  return state;
}

export function saveChatSettings(s: ChatSettings) {
  return setDoc(settingsRef, {
    ...s, welcomeText: s.welcomeText.trim(), awayText: s.awayText.trim(), days: [...s.days].sort(),
    faq: s.faq.map(({ q, a }) => ({ q: q.trim(), a: a.trim() })), updatedAt: serverTimestamp(),
  });
}

export function useAnswerRate(enabled: boolean) {
  return useQuery({
    queryKey: ['chat-answer-rate'], enabled, staleTime: 5 * 60_000,
    queryFn: async () => {
      const now = Date.now();
      const from = new Date(now - RATE_DAYS * 86_400_000);
      const [days, overdue] = await Promise.all([
        getDocs(query(collection(db, 'zarqa_chat_daily'), where(documentId(), '>=', new Date(from.getTime() + 7 * 3600_000).toISOString().slice(0, 10)))),
        getCountFromServer(query(collection(db, 'order_chats'), where('awaitingReply', '==', true),
          where('waitingSince', '>=', from), where('waitingSince', '<=', new Date(now - ANSWER_WINDOW_MS)))),
      ]);
      return answerRate(days.docs.map((d) => d.data() as ChatDay), overdue.data().count);
    },
  });
}
