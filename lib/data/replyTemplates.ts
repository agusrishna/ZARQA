'use client';

import { useEffect, useState } from 'react';
import {
  addDoc, collection, deleteDoc, doc, increment, limit, onSnapshot, query, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  TEMPLATES_MAX, parseTemplate, wordsToLearn, type ReplyContext, type ReplyTemplate,
} from '@/lib/chat/replyTemplates';

const templatesRef = collection(db, 'zarqa_reply_templates');

export function useReplyTemplates(enabled: boolean) {
  const [state, setState] = useState<{ templates?: ReplyTemplate[]; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(query(templatesRef, limit(TEMPLATES_MAX)), (snapshot) => setState({
      templates: snapshot.docs.map((d) => parseTemplate(d.id, d.data())).filter((t): t is ReplyTemplate => t !== null),
    }), () => setState({ error: 'Template balasan belum dapat dimuat.' }));
  }, [enabled]);
  return enabled ? state : {};
}

export function createTemplate(title: string, text: string) {
  return addDoc(templatesRef, {
    title: title.trim(), text: text.trim(), uses: 0, words: {}, statuses: {}, updatedAt: serverTimestamp(),
  });
}

export function updateTemplateText(id: string, title: string, text: string) {
  return updateDoc(doc(templatesRef, id), { title: title.trim(), text: text.trim(), updatedAt: serverTimestamp() });
}

export function deleteTemplate(id: string) {
  return deleteDoc(doc(templatesRef, id));
}

// One more use: the buyer words it answered and the order status it was sent in.
export function learnFromUse(template: ReplyTemplate, context: ReplyContext) {
  const update: Record<string, ReturnType<typeof increment>> = {
    uses: increment(1),
    ...(context.status ? { [`statuses.${context.status}`]: increment(1) } : {}),
  };
  for (const word of wordsToLearn(template, context.buyerText)) update[`words.${word}`] = increment(1);
  return updateDoc(doc(templatesRef, template.id), update);
}
