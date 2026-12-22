'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowLeft, Check, CheckCheck, Copy, ShoppingBag, Smile, Store, SendHorizontal } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import {
  MESSAGE_MAX_CHARS, MessageLimitError, sendOrderMessage, sendOrderPhoto, useBuyerMessageLimit, useOrderMessages,
} from '@/lib/data/orderChat';
import { markNotificationsRead, useUnreadChatNotices } from '@/lib/data/notifications';
import { useCart } from '@/lib/data/cart';
import { BUYER_MESSAGES_PER_HOUR, LIMIT_WINDOW_MS, formatRetry, remainingMessages } from '@/lib/chat/messageLimit';
import { EMOJIS, clockLabel, dayLabel, daySeparators, isShopRoom, productShareText, seenByStaff } from '@/lib/chat/room';
import { ChatPhoto, ChatPhotoButton } from '@/components/chat/ChatPhotos';
import { MessageText, useChatProduct } from '@/components/chat/SharedProduct';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatRupiah } from '@/lib/format';
import type { Order } from '@/lib/types/order';

const STATUS_LABEL: Record<Order['status'], string> = {
  awaiting_payment: 'Belum Bayar', paid: 'Sudah Dibayar', processing: 'Dikemas', shipped: 'Dikirim',
  completed: 'Selesai', cancelled: 'Dibatalkan',
};

const currentTime = () => Date.now();

function OrderCard({ order }: { order: Order }) {
  const [copied, setCopied] = useState(false);
  const first = order.items[0];
  const placed = typeof order.createdAt === 'number' ? new Date(order.createdAt) : null;
  return (
    <div className="ml-auto w-[85%] rounded-2xl bg-white p-3 shadow-sm">
      <p className="mb-2 font-semibold text-neutral-900">Kamu menanyakan pesanan ini</p>
      <Link href={`/orders/${encodeURIComponent(order.id)}`} className="flex gap-3 rounded-lg bg-neutral-50 p-2">
        <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-white">
          {first?.image && <Image src={first.image} alt="" fill sizes="64px" className="object-cover" />}
        </span>
        <span className="min-w-0 text-sm">
          <span className="block truncate text-neutral-700">{first?.name}</span>
          <span className="block text-neutral-600">{order.items.length} produk, Total: {formatRupiah(order.financials.total)}</span>
          <span className="block font-medium text-accent">{order.payment?.method === 'cod' && order.status === 'paid' ? 'Sedang Dikemas (COD)' : STATUS_LABEL[order.status]}</span>
        </span>
      </Link>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-neutral-100 pt-2 text-sm">
        <dt className="text-neutral-500">No. Pesanan</dt>
        <dd className="flex min-w-0 items-center gap-1">
          <span className="truncate font-mono text-neutral-900">{order.id}</span>
          <button type="button" aria-label="Salin nomor pesanan" className="shrink-0 text-accent"
            onClick={() => navigator.clipboard?.writeText(order.id).then(() => setCopied(true), () => {})}>
            {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          </button>
        </dd>
        {placed && (
          <>
            <dt className="text-neutral-500">Waktu Pesanan</dt>
            <dd className="text-neutral-900">{placed.toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

/** The buyer's Shopee-style chat with ZARQA about one order, or with the shop before buying. */
export function BuyerChatRoom({ orderId, uid, productId }: { orderId: string; uid: string; /** The product the buyer came from. */ productId?: string }) {
  const shop = isShopRoom(orderId);
  const asked = useChatProduct(productId);
  const [askedSent, setAskedSent] = useState(false);
  const router = useRouter();
  const { items: cartItems } = useCart();
  const { messages, error } = useOrderMessages(orderId, true);
  const buyerLimit = useBuyerMessageLimit(orderId, true);
  const unread = useUnreadChatNotices(uid);
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => (shop ? undefined : onSnapshot(doc(db, 'orders', orderId),
    snap => setOrder(snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } : null),
    () => setOrder(null))), [orderId, shop]);

  // Opening the room reads ZARQA's replies, like Shopee clears the chat badge.
  const unreadHere = unread.filter(item => item.orderId === orderId).map(item => item.id).join(',');
  useEffect(() => {
    if (unreadHere) void markNotificationsRead(uid, unreadHere.split(',')).catch(() => undefined);
  }, [uid, unreadHere]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages?.length]);

  const rows = useMemo(() => (messages ?? []).map(m => ({ ...m, at: m.createdAt?.toMillis() ?? 0 })), [messages]);
  const separators = daySeparators(rows.map(r => r.at));
  const seen = seenByStaff(rows);
  const remaining = buyerLimit !== undefined ? remainingMessages(buyerLimit, now) : null;
  const retryAt = buyerLimit ? buyerLimit.windowStartMs + LIMIT_WINDOW_MS : 0;
  const shareable = useMemo(() => {
    const seenIds = new Set<string>();
    return [...(order?.items ?? []), ...cartItems].filter(item => !seenIds.has(item.productId) && seenIds.add(item.productId))
      .map(item => ({ productId: item.productId, name: item.name, image: item.image }));
  }, [order, cartItems]);

  async function send(text: string) {
    const body = text.trim();
    if (!body || sending) return false;
    if (body.length > MESSAGE_MAX_CHARS) {
      setSendError(`Pesan paling banyak ${MESSAGE_MAX_CHARS} karakter.`);
      return false;
    }
    setSending(true);
    setSendError('');
    try {
      await sendOrderMessage(orderId, 'buyer', uid, body);
      return true;
    } catch (cause) {
      setSendError(cause instanceof MessageLimitError
        ? `Batas ${BUYER_MESSAGES_PER_HOUR} pesan per jam tercapai. Coba lagi setelah ${formatRetry(cause.retryAtMs)}.`
        : 'Pesan belum terkirim. Coba lagi.');
      return false;
    } finally {
      setSending(false);
      setNow(currentTime());
    }
  }

  async function sendPhoto(photo: Blob) {
    try {
      await sendOrderPhoto(orderId, 'buyer', uid, uid, photo);
      return '';
    } catch (cause) {
      return cause instanceof MessageLimitError
        ? `Batas ${BUYER_MESSAGES_PER_HOUR} pesan per jam tercapai. Coba lagi setelah ${formatRetry(cause.retryAtMs)}.`
        : 'Foto belum terkirim. Coba lagi.';
    } finally {
      setNow(currentTime());
    }
  }

  if (order === null) return <p role="alert" className="p-6 text-center text-sm text-neutral-600">Chat untuk pesanan ini tidak ditemukan.</p>;

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-100">
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-white px-3 py-2.5 shadow-sm">
        <button type="button" aria-label="Kembali" onClick={() => router.back()} className="text-accent"><ArrowLeft size={24} aria-hidden /></button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-extrabold text-white">Z</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-neutral-900">ZARQA Official</span>
          <span className="flex items-center gap-1 text-xs text-neutral-500"><span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />Membalas pada jam kerja</span>
        </span>
        <Link href="/" aria-label="Kunjungi toko" className="text-neutral-700"><Store size={24} aria-hidden /></Link>
      </header>

      <div className="flex-1 space-y-2 px-3 py-3">
        {order && <OrderCard order={order} />}
        {error && <p role="alert" className="text-center text-sm text-red-700">{error}</p>}
        {!messages && !error && <p role="status" className="text-center text-sm text-neutral-500">Memuat pesan…</p>}
        {messages?.length === 0 && <p className="py-4 text-center text-sm text-neutral-500">Tanyakan apa saja soal {shop ? 'produk, ukuran, atau stok' : 'pesanan ini'}. Tim ZARQA membalas pada jam kerja.</p>}
        {rows.map((m, i) => {
          const mine = m.sender === 'buyer';
          return (
            <div key={m.id}>
              {separators[i] && m.at > 0 && (
                <p className="my-3 text-center"><span className="rounded-md bg-white px-3 py-1 text-xs text-neutral-600 shadow-sm">{dayLabel(m.at, now)}</span></p>
              )}
              <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow-sm ${mine ? 'rounded-tr-sm bg-accent-soft' : 'rounded-tl-sm bg-white'}`}>
                  {m.photo ? <ChatPhoto path={m.photo} /> : <MessageText text={m.text} />}
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-neutral-500">
                    {m.at > 0 && clockLabel(m.at)}
                    {mine && (seen[i]
                      ? <CheckCheck size={14} className="text-emerald-600" aria-label="Dibaca" />
                      : <Check size={14} aria-label="Terkirim" />)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        {productId && asked && !askedSent && (
          <div className="ml-auto w-[85%] rounded-2xl bg-white p-3 shadow-sm">
            <p className="mb-2 text-sm font-semibold text-neutral-900">Mau tanya produk ini?</p>
            <div className="flex items-center gap-3 rounded-lg bg-neutral-50 p-2">
              <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md bg-white">{asked.image && <Image src={asked.image} alt="" fill sizes="64px" className="object-cover" />}</span>
              <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 text-neutral-700">{asked.name}</span><span className="font-semibold text-accent">{formatRupiah(asked.price)}</span></span>
              <button type="button" disabled={sending || remaining === 0} onClick={() => void send(productShareText(asked.name, window.location.origin, productId)).then(sent => { if (sent) setAskedSent(true); })}
                className="min-h-9 shrink-0 rounded border border-accent px-3 text-sm text-accent disabled:opacity-40">Kirim</button>
            </div>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form onSubmit={event => { event.preventDefault(); void send(draft).then(sent => { if (sent) setDraft(''); }); }}
        className="sticky bottom-0 z-20 border-t border-neutral-200 bg-white px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2">
        {sendError && <p role="alert" className="pb-1 text-xs text-red-700">{sendError}</p>}
        {remaining !== null && remaining <= 3 && (
          <p className="pb-1 text-xs text-neutral-500">{remaining > 0 ? `Sisa ${remaining} pesan dalam satu jam` : `Batas tercapai, kirim lagi setelah ${formatRetry(retryAt)}`}</p>
        )}
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Kirim produk" onClick={() => setProductsOpen(true)} className="text-neutral-700"><ShoppingBag size={26} aria-hidden /></button>
          <ChatPhotoButton disabled={sending || remaining === 0} onSend={sendPhoto} className="text-neutral-700 disabled:opacity-40" />
          <div className="flex flex-1 items-center rounded-full border border-neutral-300 bg-white pl-4 pr-2">
            <label htmlFor="chat-draft" className="sr-only">Tulis pesan</label>
            <input id="chat-draft" value={draft} maxLength={MESSAGE_MAX_CHARS} onChange={e => setDraft(e.target.value)}
              placeholder="Tulis pesan…" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none" />
            <button type="button" aria-label="Emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(v => !v)} className="text-neutral-600"><Smile size={24} aria-hidden /></button>
          </div>
          {draft.trim() && (
            <button type="submit" aria-label="Kirim" disabled={sending || remaining === 0} className="text-accent disabled:opacity-40"><SendHorizontal size={26} aria-hidden /></button>
          )}
        </div>
        {emojiOpen && (
          <div className="grid grid-cols-10 gap-1 pt-2 text-xl">
            {EMOJIS.map(emoji => (
              <button key={emoji} type="button" onClick={() => setDraft(d => (d + emoji).slice(0, MESSAGE_MAX_CHARS))} aria-label={`Sisipkan ${emoji}`}>{emoji}</button>
            ))}
          </div>
        )}
      </form>

      <BottomSheet open={productsOpen} onOpenChange={setProductsOpen} title="Kirim Produk">
        {shareable.length === 0 ? (
          <p className="py-6 text-center text-sm text-neutral-500">Belum ada produk di {shop ? '' : 'pesanan atau '}keranjangmu.</p>
        ) : (
          <div className="divide-y divide-neutral-100">
            {shareable.map(item => (
              <button key={item.productId} type="button" disabled={sending}
                onClick={() => { setProductsOpen(false); void send(productShareText(item.name, window.location.origin, item.productId)); }}
                className="flex w-full items-center gap-3 py-2.5 text-left text-sm">
                <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded bg-neutral-100">
                  {item.image && <Image src={item.image} alt="" fill sizes="48px" className="object-cover" />}
                </span>
                <span className="line-clamp-2 flex-1 text-neutral-900">{item.name}</span>
                <span className="rounded border border-accent px-2 py-1 text-xs text-accent">Kirim</span>
              </button>
            ))}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
