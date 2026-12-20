'use client';

import { useState } from 'react';
import {
  MESSAGE_MAX_CHARS, MESSAGES_SHOWN, MessageLimitError, sendOrderMessage, useBuyerMessageLimit, useOrderMessages,
  type MessageSender,
} from '@/lib/data/orderChat';
import { BUYER_MESSAGES_PER_HOUR, LIMIT_WINDOW_MS, formatRetry, remainingMessages } from '@/lib/chat/messageLimit';

const LABELS: Record<MessageSender, Record<MessageSender, string>> = {
  buyer: { buyer: 'Anda', staff: 'ZARQA' },
  staff: { buyer: 'Pembeli', staff: 'Staf ZARQA' },
};

export function OrderChat({ orderId, viewer, uid }: { orderId: string; viewer: MessageSender; uid: string }) {
  const { messages, error } = useOrderMessages(orderId, true);
  const buyerLimit = useBuyerMessageLimit(orderId, viewer === 'buyer');
  const [now, setNow] = useState(() => Date.now());
  const remaining = viewer === 'buyer' && buyerLimit !== undefined ? remainingMessages(buyerLimit, now) : null;
  const retryAt = buyerLimit ? buyerLimit.windowStartMs + LIMIT_WINDOW_MS : 0;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const text = draft.trim();

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text || text.length > MESSAGE_MAX_CHARS) return;
    setSending(true);
    setSendError('');
    try {
      await sendOrderMessage(orderId, viewer, uid, text);
      setDraft('');
      setNow(Date.now());
    } catch (cause) {
      setNow(Date.now());
      setSendError(cause instanceof MessageLimitError
        ? `Batas ${BUYER_MESSAGES_PER_HOUR} pesan per jam untuk pesanan ini tercapai. Coba lagi setelah ${formatRetry(cause.retryAtMs)}.`
        : 'Pesan belum terkirim. Coba lagi.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label="Pesan pesanan" className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-3">
      <div>
        <h2 className="font-semibold text-neutral-900">Pesan</h2>
        <p className="text-xs text-neutral-500">
          {viewer === 'buyer'
            ? 'Tanyakan soal pesanan ini. Tim ZARQA membalas pada jam kerja, bukan secara langsung.'
            : 'Balasan muncul di halaman pesanan pembeli dan sebagai notifikasi.'}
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
                <span className="whitespace-pre-wrap break-words text-neutral-900">{message.text}</span>
              </li>
            );
          })}
        </ol>
      )}
      <form onSubmit={send} className="grid gap-2">
        <label className="grid gap-1 text-sm text-neutral-700">
          <span className="sr-only">Tulis pesan</span>
          <textarea value={draft} onChange={(e) => { setDraft(e.target.value); setSendError(''); }}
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
          <button type="submit" disabled={sending || !text || remaining === 0}
            className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40">
            {sending ? 'Mengirim…' : 'Kirim'}
          </button>
        </div>
        {sendError && <p role="alert" className="text-sm text-red-700">{sendError}</p>}
      </form>
    </section>
  );
}
