'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  MESSAGE_MAX_CHARS, MESSAGES_SHOWN, MessageLimitError, sendOrderMessage, sendOrderPhoto, useBuyerMessageLimit, useOrderMessages,
  type MessageSender,
} from '@/lib/data/orderChat';
import { BUYER_MESSAGES_PER_HOUR, LIMIT_WINDOW_MS, formatRetry, remainingMessages } from '@/lib/chat/messageLimit';
import { ChatPhoto, ChatPhotoButton } from '@/components/chat/ChatPhotos';
import { MessageText } from '@/components/chat/SharedProduct';
import { isShopRoom } from '@/lib/chat/room';
import { learnFromUse, useReplyTemplates } from '@/lib/data/replyTemplates';
import {
  applyTemplate, insertIntoDraft, sortTemplates, suggestTemplates, templatesWithoutOrder, type ReplyContext, type ReplyTemplate,
} from '@/lib/chat/replyTemplates';

// Read in event handlers only, after a send settles.
const currentTime = () => Date.now();

const LABELS: Record<MessageSender, Record<MessageSender, string>> = {
  buyer: { buyer: 'Anda', staff: 'ZARQA' },
  staff: { buyer: 'Pembeli', staff: 'Staf ZARQA' },
};

// Order details that staff replies can fill in; buyers do not pass it.
type ReplyOrder = Pick<ReplyContext, 'status' | 'waybill' | 'courier'>;

export function OrderChat({ orderId, buyerId, viewer, uid, reply }: {
  orderId: string; buyerId: string; viewer: MessageSender; uid: string; reply?: ReplyOrder;
}) {
  const { messages, error } = useOrderMessages(orderId, true);
  const buyerLimit = useBuyerMessageLimit(orderId, viewer === 'buyer');
  const [now, setNow] = useState(() => Date.now());
  const remaining = viewer === 'buyer' && buyerLimit !== undefined ? remainingMessages(buyerLimit, now) : null;
  const retryAt = buyerLimit ? buyerLimit.windowStartMs + LIMIT_WINDOW_MS : 0;
  const staffReplies = viewer === 'staff' && reply !== undefined;
  const { templates: all } = useReplyTemplates(staffReplies);
  const shop = isShopRoom(orderId);
  // Templates about an order make no sense before one exists.
  const templates = shop && all ? templatesWithoutOrder(all) : all;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [used, setUsed] = useState<ReplyTemplate | null>(null);
  const text = draft.trim();

  const buyerText = useMemo(
    () => [...(messages ?? [])].reverse().find((m) => m.sender === 'buyer')?.text ?? '',
    [messages],
  );
  const context: ReplyContext | null = reply ? { orderId, buyerText, ...reply } : null;
  const suggestions = context && templates ? suggestTemplates(templates, context) : [];

  function pickTemplate(template: ReplyTemplate) {
    if (!context) return;
    const next = insertIntoDraft(draft, applyTemplate(template.text, context), MESSAGE_MAX_CHARS);
    if (next === null) {
      setSendError(`Template tidak muat; pesan paling banyak ${MESSAGE_MAX_CHARS} karakter.`);
      return;
    }
    setDraft(next);
    setUsed(template);
    setSendError('');
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text || text.length > MESSAGE_MAX_CHARS) return;
    setSending(true);
    setSendError('');
    try {
      await sendOrderMessage(orderId, viewer, uid, text);
      // Only a reply that was sent teaches the template. Learning is best effort.
      if (used && context) learnFromUse(used, context).catch(() => undefined);
      setDraft('');
      setUsed(null);
      setNow(currentTime());
    } catch (cause) {
      setNow(currentTime());
      setSendError(cause instanceof MessageLimitError
        ? `Batas ${BUYER_MESSAGES_PER_HOUR} pesan per jam untuk pesanan ini tercapai. Coba lagi setelah ${formatRetry(cause.retryAtMs)}.`
        : 'Pesan belum terkirim. Coba lagi.');
    } finally {
      setSending(false);
    }
  }

  async function sendPhoto(photo: Blob) {
    try {
      await sendOrderPhoto(orderId, viewer, uid, buyerId, photo);
      return '';
    } catch (cause) {
      return cause instanceof MessageLimitError
        ? `Batas ${BUYER_MESSAGES_PER_HOUR} pesan per jam untuk pesanan ini tercapai. Coba lagi setelah ${formatRetry(cause.retryAtMs)}.`
        : 'Foto belum terkirim. Coba lagi.';
    } finally {
      setNow(currentTime());
    }
  }

  return (
    <section aria-label="Pesan pesanan" className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-3">
      <div>
        <h2 className="font-semibold text-neutral-900">Pesan</h2>
        <p className="text-xs text-neutral-500">
          {viewer === 'buyer'
            ? 'Tanyakan soal pesanan ini. Tim ZARQA membalas pada jam kerja, bukan secara langsung.'
            : `Balasan muncul di ${shop ? 'chat' : 'halaman pesanan'} pembeli dan sebagai notifikasi.`}
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : !messages ? (
        <p role="status" className="text-sm text-neutral-500">Memuat pesan…</p>
      ) : messages.length === 0 ? (
        <p className="text-sm text-neutral-600">Belum ada pesan.</p>
      ) : (
        <ol aria-label="Riwayat pesan" className="grid gap-2">
          {messages.length >= MESSAGES_SHOWN && (
            <li className="text-xs text-neutral-500">{MESSAGES_SHOWN} pesan terakhir ditampilkan.</li>
          )}
          {messages.map((message) => {
            const mine = message.sender === viewer;
            return (
              <li key={message.id} className={`grid max-w-[85%] gap-0.5 rounded-lg px-3 py-2 text-sm ${mine ? 'justify-self-end bg-emerald-50' : 'justify-self-start bg-neutral-100'}`}>
                <span className="text-xs font-medium text-neutral-600">
                  {LABELS[viewer][message.sender]}
                  {message.createdAt && (
                    <> · {message.createdAt.toDate().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</>
                  )}
                </span>
                {message.photo ? <ChatPhoto path={message.photo} />
                  : <MessageText text={message.text} />}
              </li>
            );
          })}
        </ol>
      )}
      {staffReplies && templates && (
        <div className="grid gap-2 rounded-md bg-neutral-50 p-2" aria-label="Saran balasan">
          {suggestions.length > 0 ? (
            <>
              <p className="text-xs font-medium text-neutral-700">Saran balasan</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map(({ template, reason }) => (
                  <button key={template.id} type="button" onClick={() => pickTemplate(template)} title={reason}
                    className="grid rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-left text-sm hover:border-neutral-900 focus-visible:outline-2 focus-visible:outline-neutral-900">
                    <span className="font-medium text-neutral-900">{template.title}</span>
                    <span className="text-xs text-neutral-500">{reason}</span>
                  </button>
                ))}
              </div>
              {templates.length > suggestions.length && (
                <label className="flex items-center gap-2 text-xs text-neutral-600">
                  Template lain
                  <select value="" onChange={(e) => {
                    const picked = templates.find((t) => t.id === e.target.value);
                    if (picked) pickTemplate(picked);
                  }} className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm text-neutral-900">
                    <option value="">Pilih…</option>
                    {sortTemplates(templates).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                  </select>
                </label>
              )}
            </>
          ) : (
            <p className="text-xs text-neutral-600">
              Belum ada template balasan{shop && ' yang cocok'}. <Link href="/seller/messages/templates" className="underline">Buat template</Link>
            </p>
          )}
        </div>
      )}
      <form onSubmit={send} className="grid gap-2">
        <label className="grid gap-1 text-sm text-neutral-700">
          <span className="sr-only">Tulis pesan</span>
          <textarea value={draft} onChange={(e) => {
            setDraft(e.target.value);
            setSendError('');
            if (!e.target.value.trim()) setUsed(null);
          }}
            maxLength={MESSAGE_MAX_CHARS} rows={3} placeholder="Tulis pesan…"
            className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900" />
        </label>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-neutral-500">
            {draft.length}/{MESSAGE_MAX_CHARS}
            {remaining !== null && (remaining > 0
              ? ` · sisa ${remaining} pesan dalam satu jam`
              : ` · batas tercapai, kirim lagi setelah ${formatRetry(retryAt)}`)}
          </span>
          <span className="flex items-center gap-3">
            <ChatPhotoButton disabled={sending || remaining === 0} onSend={sendPhoto} className="p-1 text-neutral-700 disabled:opacity-40" />
            <button type="submit" disabled={sending || !text || remaining === 0}
              className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40">
              {sending ? 'Mengirim…' : 'Kirim'}
            </button>
          </span>
        </div>
        {sendError && <p role="alert" className="text-sm text-red-700">{sendError}</p>}
      </form>
    </section>
  );
}
