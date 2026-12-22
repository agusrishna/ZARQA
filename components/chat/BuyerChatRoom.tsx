'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Package, ShoppingBag, Store } from 'lucide-react';
import {
  MESSAGES_PAGE, MessageLimitError, sendChatMessage, useBuyerMessageLimit, useBuyerOrders, useBuyerThread, useChatMessages, type Outgoing,
} from '@/lib/data/shopChat';
import { useChatSettings } from '@/lib/data/chatSettings';
import { markNotificationsRead, useUnreadChatNotices } from '@/lib/data/notifications';
import { useCart } from '@/lib/data/cart';
import { BUYER_MESSAGES_PER_HOUR, LIMIT_WINDOW_MS, formatRetry, remainingMessages } from '@/lib/chat/messageLimit';
import { hoursLabel, isShopOpen } from '@/lib/chat/settings';
import { ChatComposer } from '@/components/chat/ChatComposer';
import { OrderLine } from '@/components/chat/ChatCards';
import { MessageList } from '@/components/chat/MessageList';
import { useChatProduct } from '@/components/chat/SharedProduct';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatRupiah } from '@/lib/format';

const currentTime = () => Date.now();
const sendButton = 'min-h-9 shrink-0 rounded border border-accent px-3 text-sm text-accent disabled:opacity-40';

/** The buyer's one conversation with ZARQA, about anything. */
export function BuyerChatRoom({ uid, productId, orderId }: { uid: string; /** What the buyer came from. */ productId?: string; orderId?: string }) {
  const router = useRouter();
  const { items: cartItems } = useCart();
  const { thread } = useBuyerThread(uid);
  const [size, setSize] = useState(MESSAGES_PAGE);
  const { messages, more, error } = useChatMessages(uid, thread?.orderIds, size);
  const orders = useBuyerOrders(uid);
  const { settings } = useChatSettings();
  const limit = useBuyerMessageLimit(uid);
  const unread = useUnreadChatNotices(uid);
  const asked = useChatProduct(productId);
  const askedOrder = orderId ? orders?.find((order) => order.id === orderId) : undefined;
  const [askedSent, setAskedSent] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sheet, setSheet] = useState<'products' | 'orders' | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Opening the room reads ZARQA's replies, like Shopee clears the chat badge.
  const unreadIds = unread.map((item) => item.id).join(',');
  useEffect(() => {
    if (unreadIds) void markNotificationsRead(uid, unreadIds.split(',')).catch(() => undefined);
  }, [uid, unreadIds]);

  const remaining = limit !== undefined ? remainingMessages(limit, now) : null;
  const shareable = useMemo(() => {
    const seenIds = new Set<string>();
    return [...cartItems, ...(orders ?? []).flatMap((order) => order.items)].filter((item) => !seenIds.has(item.productId) && seenIds.add(item.productId)).slice(0, 30);
  }, [orders, cartItems]);
  const blocked = sending || remaining === 0;

  /** Resolves to an error message, or '' once sent. */
  async function deliver(content: Outgoing): Promise<string> {
    try {
      await sendChatMessage(uid, 'buyer', uid, content);
      return '';
    } catch (cause) {
      return cause instanceof MessageLimitError
        ? `Batas ${BUYER_MESSAGES_PER_HOUR} pesan per jam tercapai. Coba lagi setelah ${formatRetry(cause.retryAtMs)}.`
        : 'Belum terkirim. Coba lagi.';
    } finally {
      setNow(currentTime());
    }
  }

  async function send(content: Outgoing) {
    if (sending) return false;
    setSending(true);
    const problem = await deliver(content);
    setSending(false);
    setSendError(problem);
    return !problem;
  }

  const faq = settings?.faqOn ? settings.faq : [];
  const askedCard = asked && productId ? { type: 'product' as const, id: productId, name: asked.name } : askedOrder ? { type: 'order' as const, id: askedOrder.id, name: undefined } : null;

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-100">
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-white px-3 py-2.5 shadow-sm">
        <button type="button" aria-label="Kembali" onClick={() => router.back()} className="text-accent"><ArrowLeft size={24} aria-hidden /></button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-extrabold text-white">Z</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-neutral-900">ZARQA Official</span>
          <span className="flex items-center gap-1 text-xs text-neutral-600">{settings && isShopOpen(settings, now) && <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />}{hoursLabel(settings ?? null, now)}</span>
        </span>
        <Link href="/" aria-label="Kunjungi toko" className="text-neutral-700"><Store size={24} aria-hidden /></Link>
      </header>

      <div className="flex-1 space-y-2 px-3 py-3">
        {error && <p role="alert" className="text-center text-sm text-red-700">{error}</p>}
        {!messages && !error && <p role="status" className="text-center text-sm text-neutral-600">Memuat pesan…</p>}
        {messages?.length === 0 && <p className="py-4 text-center text-sm text-neutral-600">Tanyakan apa saja soal produk, ukuran, stok, atau pesananmu.</p>}
        {askedCard && !askedSent && (
          <div className="sticky top-16 z-10 ml-auto w-[88%] rounded-2xl bg-white p-3 shadow-sm">
            <p className="mb-2 text-sm font-semibold text-neutral-900">{askedCard.type === 'product' ? 'Mau tanya produk ini?' : 'Mau tanya pesanan ini?'}</p>
            <div className="flex items-center gap-3 rounded-lg bg-neutral-50 p-2">
              {askedOrder && askedCard.type === 'order' ? <OrderLine order={askedOrder} /> : asked && <>
                <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-white">{asked.image && <Image src={asked.image} alt="" fill sizes="56px" className="object-cover" />}</span>
                <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 text-neutral-700">{asked.name}</span><span className="font-semibold text-accent">{formatRupiah(asked.price)}</span></span>
              </>}
              <button type="button" disabled={blocked} onClick={() => void send({ card: { type: askedCard.type, id: askedCard.id }, name: askedCard.name }).then((sent) => { if (sent) setAskedSent(true); })} className={sendButton}>Kirim</button>
            </div>
          </div>
        )}
        {messages && <MessageList messages={messages} viewer="buyer" nowMs={now} more={more} onMore={() => setSize((n) => n + MESSAGES_PAGE)} />}
      </div>

      <div className="sticky bottom-0 z-20">
        {faq.length > 0 && (
          <div role="group" aria-label="Pertanyaan umum" className="flex gap-2 overflow-x-auto bg-neutral-100/95 px-3 py-2">
            {faq.map(({ q }) => <button key={q} type="button" disabled={blocked} onClick={() => void send({ text: q })} className="min-h-9 shrink-0 rounded-full border border-accent bg-white px-3 text-sm text-accent disabled:opacity-40">{q}</button>)}
          </div>
        )}
        <ChatComposer draft={draft} onDraft={setDraft} disabled={blocked} error={sendError} onPhoto={(photo) => deliver({ photo })}
          onSend={() => { const text = draft.trim(); if (text) void send({ text }).then((sent) => { if (sent) setDraft(''); }); }}
          note={remaining !== null && remaining <= 5 ? (remaining > 0 ? `Sisa ${remaining} pesan dalam satu jam` : `Batas tercapai, kirim lagi setelah ${formatRetry((limit?.windowStartMs ?? 0) + LIMIT_WINDOW_MS)}`) : undefined}
          tools={[
            { label: 'Produk', icon: <ShoppingBag size={24} />, onClick: () => setSheet('products') },
            { label: 'Pesanan', icon: <Package size={24} />, onClick: () => setSheet('orders') },
          ]} />
      </div>

      <BottomSheet open={sheet !== null} onOpenChange={(open) => { if (!open) setSheet(null); }} title={sheet === 'orders' ? 'Kirim Pesanan' : 'Kirim Produk'}>
        {sheet === 'products' && (shareable.length === 0 ? <p className="py-6 text-center text-sm text-neutral-600">Belum ada produk di keranjang atau pesananmu.</p> : (
          <div className="divide-y divide-neutral-100">
            {shareable.map((item) => (
              <div key={item.productId} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded bg-neutral-100">{item.image && <Image src={item.image} alt="" fill sizes="48px" className="object-cover" />}</span>
                <span className="line-clamp-2 flex-1 text-neutral-900">{item.name}</span>
                <button type="button" disabled={blocked} aria-label={`Kirim ${item.name}`} onClick={() => { setSheet(null); void send({ card: { type: 'product', id: item.productId }, name: item.name }); }} className={sendButton}>Kirim</button>
              </div>
            ))}
          </div>
        ))}
        {sheet === 'orders' && (!orders ? <p role="status" className="py-6 text-center text-sm text-neutral-600">Memuat pesanan…</p> : orders.length === 0 ? <p className="py-6 text-center text-sm text-neutral-600">Belum ada pesanan.</p> : (
          <div className="divide-y divide-neutral-100">
            {orders.map((order) => (
              <div key={order.id} className="flex items-center gap-3 py-2.5"><OrderLine order={order} />
                <button type="button" disabled={blocked} aria-label={`Kirim pesanan ${order.id}`} onClick={() => { setSheet(null); void send({ card: { type: 'order', id: order.id } }); }} className={sendButton}>Kirim</button></div>
            ))}
          </div>
        ))}
      </BottomSheet>
    </div>
  );
}
