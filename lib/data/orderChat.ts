'use client';

import { useEffect, useState } from 'react';
import {
  collection, doc, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, where,
  type DocumentData, type DocumentReference, type Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '@/lib/firebase/client';
import { PHOTO_TEXT, chatPhotoPath } from '@/lib/chat/photo';
import { decideBuyerMessage, type LimitState } from '@/lib/chat/messageLimit';
import { roomPath } from '@/lib/chat/room';

export const MESSAGE_MAX_CHARS = 1000;
export const MESSAGES_SHOWN = 50;
export const INBOX_PAGE_SIZE = 25;

export type MessageSender = 'buyer' | 'staff';

export interface OrderMessage {
  id: string;
  sender: MessageSender;
  authorId: string;
  text: string;
  // Storage path of the photo this message carries.
  photo?: string;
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
  // Only on conversations without an order.
  buyerName?: string;
}

// Rooms are named by order id, or shop-{buyerId} for questions before buying.
const messagesRef = (roomId: string) => collection(db, `${roomPath(roomId)}/messages`);

// The latest messages of one order, oldest first for reading.
export function useOrderMessages(orderId: string, enabled: boolean) {
  const [state, setState] = useState<{ key?: string; messages?: OrderMessage[]; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      query(messagesRef(orderId), orderBy('createdAt', 'desc'), limit(MESSAGES_SHOWN)),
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

export class MessageLimitError extends Error {
  constructor(readonly retryAtMs: number) {
    super('Buyer message limit reached');
  }
}

const limitRef = (orderId: string) => doc(db, `${roomPath(orderId)}/chat_limits/buyer`);

function toLimitState(data: Record<string, unknown> | undefined): LimitState | null {
  const start = data?.windowStart as Timestamp | undefined;
  return start && typeof data?.count === 'number' ? { windowStartMs: start.toMillis(), count: data.count } : null;
}

// The buyer's message counter for this order, for showing what is left.
export function useBuyerMessageLimit(orderId: string, enabled: boolean) {
  const [state, setState] = useState<{ key?: string; limit?: LimitState | null }>({});
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(limitRef(orderId),
      (snapshot) => setState({ key: orderId, limit: toLimitState(snapshot.data()) }),
      () => setState({ key: orderId, limit: null }));
  }, [orderId, enabled]);
  return state.key === orderId ? state.limit : undefined;
}

export async function sendOrderMessage(orderId: string, sender: MessageSender, authorId: string, text: string) {
  await writeMessage(doc(messagesRef(orderId)), orderId, sender, { sender, authorId, text, createdAt: serverTimestamp() });
}

// The photo is stored first, so a message never points at a missing file.
export async function sendOrderPhoto(orderId: string, sender: MessageSender, authorId: string, buyerId: string, photo: Blob) {
  const message = doc(messagesRef(orderId));
  const path = chatPhotoPath(buyerId, orderId, message.id);
  await uploadBytes(ref(storage, path), photo, { contentType: 'image/jpeg', cacheControl: 'private, max-age=86400' });
  await writeMessage(message, orderId, sender, { sender, authorId, text: PHOTO_TEXT, photo: path, createdAt: serverTimestamp() });
}

async function writeMessage(message: DocumentReference, orderId: string, sender: MessageSender, data: DocumentData) {
  if (sender === 'staff') return setDoc(message, data);
  // Buyers write the message and their hourly counter together; rules check both.
  await runTransaction(db, async (transaction) => {
    const current = await transaction.get(limitRef(orderId));
    const decision = decideBuyerMessage(toLimitState(current.data()), Date.now());
    if (!decision.allowed) throw new MessageLimitError(decision.retryAtMs);
    transaction.set(message, data);
    const windowStart = decision.reset ? serverTimestamp() : current.data()?.windowStart;
    transaction.set(limitRef(orderId), { windowStart, count: decision.count, lastMessageId: message.id });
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

// The buyer's own conversations, newest first, for the chat list.
export function useBuyerChatThreads(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; threads?: OrderChatThread[]; error?: string }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, 'order_chats'), where('userId', '==', uid), orderBy('lastMessageAt', 'desc'), limit(50)),
      (snapshot) => setState({ uid, threads: snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderChatThread, 'id'>) })) }),
      () => setState({ uid, error: 'Chat belum dapat dimuat.' }),
    );
  }, [uid]);
  return state.uid === uid ? state : {};
}
