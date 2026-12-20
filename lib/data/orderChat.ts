'use client';

import { useEffect, useState } from 'react';
import {
  addDoc, collection, limit, onSnapshot, orderBy, query, serverTimestamp, where, type Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export const MESSAGE_MAX_CHARS = 1000;
export const MESSAGES_SHOWN = 50;
export const INBOX_PAGE_SIZE = 25;

export type MessageSender = 'buyer' | 'staff';

export interface OrderMessage {
  id: string;
  sender: MessageSender;
  authorId: string;
  text: string;
  createdAt?: Timestamp;
}

export interface OrderChatThread {
  id: string;
  orderId: string;
  userId: string;
  lastText: string;
  lastSender: MessageSender;
  lastMessageAt?: Timestamp;
  awaitingReply: boolean;
}

// The latest messages of one order, oldest first for reading.
export function useOrderMessages(orderId: string, enabled: boolean) {
  const [state, setState] = useState<{ key?: string; messages?: OrderMessage[]; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      query(collection(db, 'orders', orderId, 'messages'), orderBy('createdAt', 'desc'), limit(MESSAGES_SHOWN)),
      (snapshot) => setState({
        key: orderId,
        // Pending writes have no server time yet; estimate it so they show now.
        messages: snapshot.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<OrderMessage, 'id'>) })).reverse(),
      }),
      () => setState({ key: orderId, error: 'Pesan belum dapat dimuat.' }),
    );
  }, [orderId, enabled]);
  return state.key === orderId ? state : {};
}

export function sendOrderMessage(orderId: string, sender: MessageSender, authorId: string, text: string) {
  return addDoc(collection(db, 'orders', orderId, 'messages'), {
    sender, authorId, text, createdAt: serverTimestamp(),
  });
}

// Staff inbox: conversations, newest first; optionally only those waiting on staff.
export function useOrderChatThreads(onlyAwaiting: boolean, pageCount: number) {
  const key = `${onlyAwaiting}:${pageCount}`;
  const [state, setState] = useState<{ key?: string; threads?: OrderChatThread[]; more?: boolean; error?: string }>({});
  useEffect(() => {
    const size = INBOX_PAGE_SIZE * pageCount;
    return onSnapshot(
      query(
        collection(db, 'order_chats'),
        ...(onlyAwaiting ? [where('awaitingReply', '==', true)] : []),
        orderBy('lastMessageAt', 'desc'),
        limit(size + 1),
      ),
      (snapshot) => setState({
        key,
        threads: snapshot.docs.slice(0, size).map((d) => ({ id: d.id, ...(d.data() as Omit<OrderChatThread, 'id'>) })),
        more: snapshot.docs.length > size,
      }),
      () => setState({ key, error: 'Kotak pesan belum dapat dimuat.' }),
    );
  }, [key, onlyAwaiting, pageCount]);
  return state.key === key ? state : {};
}
