'use client';

import { useEffect, useState } from 'react';
import {
  collection, doc, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, where,
  type DocumentData, type Query, type QueryConstraint, type Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '@/lib/firebase/client';
import { PHOTO_TEXT, chatPhotoPath } from '@/lib/chat/photo';
import { decideBuyerMessage, type LimitState } from '@/lib/chat/messageLimit';
import { cardText, onePerBuyer, shopRoomId, type ChatCard } from '@/lib/chat/room';
import type { Order } from '@/lib/types/order';

export const MESSAGE_MAX_CHARS = 1000;
export const MESSAGES_PAGE = 50;
export const INBOX_PAGE_SIZE = 25;
const SEARCHED_THREADS = 300;

export type MessageSender = 'buyer' | 'staff';

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  authorId: string;
  text: string;
  // Storage path of the photo this message carries.
  photo?: string;
  card?: ChatCard;
  // Set on a reply the shop sent by itself.
  auto?: 'welcome' | 'away' | 'faq';
  at: number;
}

export interface ChatThread {
  id: string;
  orderId: string;
  userId: string;
  lastText: string;
  lastSender: MessageSender;
  lastAt: number;
  awaitingReply: boolean;
  waitingCount?: number;
  buyerName?: string;
  orderIds?: string[];
}

const chatPath = (buyerId: string) => `zarqa_shop_chats/${buyerId}`;

function useThreads(key: string | null, build: () => Query, size: number) {
  const [state, setState] = useState<{ key?: string | null; threads?: ChatThread[]; more?: boolean; error?: string }>({});
  useEffect(() => {
    if (key === null) return;
    return onSnapshot(build(), (snapshot) => setState({
      key, more: snapshot.docs.length > size,
      threads: onePerBuyer(snapshot.docs.slice(0, size).map((d) => {
        const data = d.data() as Omit<ChatThread, 'id' | 'lastAt'> & { lastMessageAt?: Timestamp };
        return { ...data, id: d.id, lastAt: data.lastMessageAt?.toMillis() ?? 0 };
      })),
    }), () => setState({ key, error: 'Chat belum dapat dimuat.' }));
    // The key names everything the query depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : {};
}

/** Staff inbox, one row per buyer; optionally only those waiting on staff. Searching reads further back. */
export function useChatInbox(onlyAwaiting: boolean, pageCount: number, searching: boolean) {
  const size = searching ? SEARCHED_THREADS : INBOX_PAGE_SIZE * pageCount;
  return useThreads(`${onlyAwaiting}:${size}`, () => query(collection(db, 'order_chats'),
    ...((onlyAwaiting ? [where('awaitingReply', '==', true)] : []) as QueryConstraint[]), orderBy('lastMessageAt', 'desc'), limit(size + 1)), size);
}

/** The buyer's conversation; null when they never wrote. */
export function useBuyerThread(buyerId: string) {
  const { threads, error } = useThreads(`buyer:${buyerId}`, () => query(collection(db, 'order_chats'), where('userId', '==', buyerId), limit(100)), 100);
  return { thread: threads && (threads[0] ?? null), error };
}

/**
 * The newest messages of a buyer's conversation, oldest first. Older messages
 * kept with an order are read from there and shown in the same list.
 */
export function useChatMessages(buyerId: string, orderIds: string[] | undefined, size: number) {
  const sources = [chatPath(buyerId), ...(orderIds ?? []).slice(-20).map((id) => `orders/${id}`)].join('|');
  const [state, setState] = useState<{ buyerId: string; parts: Record<string, ChatMessage[]>; failed: boolean }>({ buyerId, parts: {}, failed: false });
  useEffect(() => {
    const stops = sources.split('|').map((source) => onSnapshot(
      query(collection(db, `${source}/messages`), orderBy('createdAt', 'desc'), limit(size)),
      (snapshot) => {
        // Pending writes have no server time yet; estimate it so they show now.
        const messages = snapshot.docs.map((d) => {
          const { createdAt, ...data } = d.data({ serverTimestamps: 'estimate' }) as Omit<ChatMessage, 'id' | 'at'> & { createdAt?: Timestamp };
          return { ...data, id: d.id, at: createdAt?.toMillis() ?? 0 };
        });
        setState((s) => ({ buyerId, failed: s.failed, parts: { ...(s.buyerId === buyerId ? s.parts : {}), [source]: messages } }));
      },
      () => { if (source === chatPath(buyerId)) setState((s) => ({ ...s, buyerId, failed: true })); },
    ));
    return () => stops.forEach((stop) => stop());
  }, [buyerId, sources, size]);

  const parts = state.buyerId === buyerId ? state.parts : {};
  if (state.failed && state.buyerId === buyerId) return { error: 'Pesan belum dapat dimuat.' };
  if (!parts[chatPath(buyerId)]) return {};
  const all = Object.values(parts).flat().sort((a, b) => a.at - b.at);
  return { messages: all.slice(-size), more: all.length > size || Object.values(parts).some((part) => part.length >= size) };
}

/** A buyer's orders, newest first, for sending one in the chat. */
export function useBuyerOrders(buyerId: string) {
  const [state, setState] = useState<{ buyerId?: string; orders?: Order[] }>({});
  useEffect(() => onSnapshot(query(collection(db, 'orders'), where('userId', '==', buyerId), orderBy('createdAt', 'desc'), limit(20)),
    (snapshot) => setState({ buyerId, orders: snapshot.docs.map((d) => ({ ...(d.data() as Omit<Order, 'id'>), id: d.id })) }),
    () => setState({ buyerId, orders: [] })), [buyerId]);
  return state.buyerId === buyerId ? state.orders : undefined;
}

export class MessageLimitError extends Error {
  constructor(readonly retryAtMs: number) {
    super('Buyer message limit reached');
  }
}

const limitRef = (buyerId: string) => doc(db, `${chatPath(buyerId)}/chat_limits/buyer`);

function toLimitState(data: Record<string, unknown> | undefined): LimitState | null {
  const start = data?.windowStart as Timestamp | undefined;
  return start && typeof data?.count === 'number' ? { windowStartMs: start.toMillis(), count: data.count } : null;
}

/** The buyer's message counter, for showing what is left. */
export function useBuyerMessageLimit(buyerId: string) {
  const [state, setState] = useState<{ buyerId?: string; limit?: LimitState | null }>({});
  useEffect(() => onSnapshot(limitRef(buyerId),
    (snapshot) => setState({ buyerId, limit: toLimitState(snapshot.data()) }),
    () => setState({ buyerId, limit: null })), [buyerId]);
  return state.buyerId === buyerId ? state.limit : undefined;
}

export type Outgoing = { text: string } | { photo: Blob } | { card: ChatCard; name?: string };

export async function sendChatMessage(buyerId: string, sender: MessageSender, authorId: string, content: Outgoing) {
  const message = doc(collection(db, `${chatPath(buyerId)}/messages`));
  const data: DocumentData = { sender, authorId, createdAt: serverTimestamp() };
  if ('text' in content) data.text = content.text;
  else if ('card' in content) Object.assign(data, { text: cardText(content.card, content.name), card: content.card });
  else {
    // The photo is stored first, so a message never points at a missing file.
    const path = chatPhotoPath(buyerId, shopRoomId(buyerId), message.id);
    await uploadBytes(ref(storage, path), content.photo, { contentType: 'image/jpeg', cacheControl: 'private, max-age=86400' });
    Object.assign(data, { text: PHOTO_TEXT, photo: path });
  }
  if (sender === 'staff') return setDoc(message, data);
  // Buyers write the message and their hourly counter together; rules check both.
  await runTransaction(db, async (transaction) => {
    const current = await transaction.get(limitRef(buyerId));
    const decision = decideBuyerMessage(toLimitState(current.data()), Date.now());
    if (!decision.allowed) throw new MessageLimitError(decision.retryAtMs);
    transaction.set(message, data);
    const windowStart = decision.reset ? serverTimestamp() : current.data()?.windowStart;
    transaction.set(limitRef(buyerId), { windowStart, count: decision.count, lastMessageId: message.id });
  });
}
