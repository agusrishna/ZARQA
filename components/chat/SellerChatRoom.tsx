'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, NotebookPen, Package, ShoppingBag, Sparkles, TicketPercent } from 'lucide-react';
import { MESSAGES_PAGE, MESSAGE_MAX_CHARS, sendChatMessage, useBuyerOrders, useBuyerThread, useChatMessages, type Outgoing } from '@/lib/data/shopChat';
import { learnFromUse, useReplyTemplates } from '@/lib/data/replyTemplates';
import { aiErrorText, askReplyDraft, useAiEnabled } from '@/lib/data/aiAssist';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { useActiveVouchers } from '@/lib/data/vouchers';
import { applyTemplate, insertIntoDraft, sortTemplates, suggestTemplates, templatesWithoutOrder, type ReplyContext, type ReplyTemplate } from '@/lib/chat/replyTemplates';
import { ChatComposer } from '@/components/chat/ChatComposer';
import { OrderLine } from '@/components/chat/ChatCards';
import { MessageList } from '@/components/chat/MessageList';
import { ProductPicker } from '@/components/seller/promo/ProductPicker';
import { Avatar, ErrorNote, Loading } from '@/components/seller/SellerUi';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { minSpendLabel, voucherLabel } from '@/lib/vouchers/label';
import { scopeLabel } from '@/lib/vouchers/scope';

type Sheet = 'products' | 'orders' | 'vouchers' | 'templates';
const SHEET_TITLE: Record<Sheet, string> = { products: 'Kirim Produk', orders: 'Kirim Pesanan', vouchers: 'Kirim Voucher', templates: 'Template Balasan' };
const sendButton = 'min-h-9 shrink-0 rounded border border-accent px-3 text-sm text-accent disabled:opacity-40';

/** Staff side of a buyer's conversation, with the order it is about on top. */
export function SellerChatRoom({ buyerId, uid, orderId }: { buyerId: string; uid: string; /** The order staff came from. */ orderId?: string }) {
  const { thread } = useBuyerThread(buyerId);
  const [size, setSize] = useState(MESSAGES_PAGE);
  const { messages, more, error } = useChatMessages(buyerId, thread?.orderIds, size);
  const orders = useBuyerOrders(buyerId);
  const { templates: all } = useReplyTemplates(true);
  const [draft, setDraft] = useState('');
  const [used, setUsed] = useState<ReplyTemplate | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const { enabled: aiOn } = useAiEnabled();
  const [drafting, setDrafting] = useState(false);
  const [aiDraft, setAiDraft] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [now] = useState(() => Date.now());

  // The order staff came from, else the last one sent in the chat, else the newest.
  const mentioned = messages?.findLast((m) => m.card?.type === 'order')?.card?.id;
  const order = orders?.find((o) => o.id === orderId) ?? orders?.find((o) => o.id === mentioned) ?? orders?.[0];
  const name = thread?.buyerName ?? order?.shipping.customer_name ?? 'Pembeli';
  // Templates about an order make no sense before one exists.
  const templates = all && (order ? all : templatesWithoutOrder(all));
  const buyerText = messages?.findLast((m) => m.sender === 'buyer' && !m.card && !m.photo)?.text ?? '';
  const context: ReplyContext = { orderId: order?.id ?? '', buyerText, status: order?.status, waybill: order?.shipping.waybill_number, courier: order?.shipping.courier };
  const waiting = messages?.findLast((m) => !m.auto)?.sender === 'buyer';
  const canDraft = aiOn === true && waiting && !draft;
  const suggestions = templates && waiting && !draft ? suggestTemplates(templates, context) : [];

  async function draftWithAi() {
    setSendError('');
    setDrafting(true);
    try {
      const text = await askReplyDraft(buyerId, order?.id);
      // Staff may have started typing while the draft was on its way.
      setDraft((current) => current || text.slice(0, MESSAGE_MAX_CHARS));
      setAiDraft(true);
    } catch (cause) {
      setSendError(aiErrorText(cause));
    } finally {
      setDrafting(false);
    }
  }

  function pickTemplate(template: ReplyTemplate) {
    setSheet(null);
    const next = insertIntoDraft(draft, applyTemplate(template.text, context), MESSAGE_MAX_CHARS);
    if (next === null) { setSendError(`Template tidak muat; pesan paling banyak ${MESSAGE_MAX_CHARS} karakter.`); return; }
    setDraft(next);
    setUsed(template);
    setSendError('');
  }

  /** Resolves to an error message, or '' once sent. */
  const deliver = (content: Outgoing) => sendChatMessage(buyerId, 'staff', uid, content).then(() => '', () => 'Belum terkirim. Coba lagi.');

  async function send(content: Outgoing) {
    if (sending) return false;
    setSheet(null);
    setSending(true);
    const problem = await deliver(content);
    setSending(false);
    setSendError(problem);
    return !problem;
  }

  async function sendDraft() {
    const text = draft.trim();
    if (!text || !(await send({ text }))) return;
    // Only a reply that was sent teaches the template. Learning is best effort.
    if (used) learnFromUse(used, context).catch(() => undefined);
    setDraft('');
    setUsed(null);
    setAiDraft(false);
  }

  return (
    <section aria-label={`Chat dengan ${name}`} className="-m-3 flex min-h-[calc(100dvh-3.5rem)] flex-col lg:mx-auto lg:my-0 lg:max-w-2xl">
      <div className="sticky top-14 z-10 border-b border-neutral-200 bg-white">
        <Link href={`/seller/customers/${encodeURIComponent(buyerId)}`} className="flex items-center gap-3 px-3 py-2">
          <Avatar name={name} size={40} />
          <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold text-neutral-900">{name}</span>
            <span className="block text-xs text-neutral-600">{orders ? (orders.length ? `${orders.length >= 20 ? '20+' : orders.length} pesanan` : 'Belum pernah memesan') : 'Memuat…'}</span></span>
          <ChevronRight size={18} className="shrink-0 text-neutral-500" aria-hidden="true" />
        </Link>
        {order && <Link href={`/seller/orders/${encodeURIComponent(order.id)}`} aria-label={`Buka pesanan ${order.id}`} className="flex items-center gap-2 border-t border-neutral-100 px-3 py-2"><OrderLine order={order} /><ChevronRight size={18} className="shrink-0 text-neutral-500" aria-hidden="true" /></Link>}
      </div>

      <div className="flex-1 px-3 py-3">
        {error ? <ErrorNote>{error}</ErrorNote> : !messages ? <Loading>Memuat chat…</Loading> : messages.length === 0
          ? <p className="py-6 text-center text-sm text-neutral-600">Belum ada pesan. Balasanmu muncul di chat pembeli dan sebagai notifikasi.</p>
          : <MessageList messages={messages} viewer="staff" nowMs={now} more={more} onMore={() => setSize((n) => n + MESSAGES_PAGE)} />}
      </div>

      <div className="sticky bottom-0 z-10">
        {(suggestions.length > 0 || canDraft) && (
          <div role="group" aria-label="Saran balasan" className="flex gap-2 overflow-x-auto bg-neutral-100/95 px-3 py-2">
            {canDraft && <button type="button" onClick={() => void draftWithAi()} disabled={drafting} className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-accent px-3 text-sm font-medium text-white disabled:opacity-60"><Sparkles size={15} aria-hidden="true" />{drafting ? 'Menyusun…' : 'Buat balasan AI'}</button>}
            {suggestions.map(({ template, reason }) => <button key={template.id} type="button" onClick={() => pickTemplate(template)} title={reason} className="min-h-9 shrink-0 rounded-full border border-accent bg-white px-3 text-sm text-accent">{template.title}</button>)}
          </div>
        )}
        <ChatComposer draft={draft} onDraft={(next) => { setDraft(next); setSendError(''); if (!next.trim()) { setUsed(null); setAiDraft(false); } }} note={aiDraft && draft ? 'Konsep dari AI. Periksa dulu sebelum dikirim.' : undefined} disabled={sending} error={sendError}
          onSend={() => void sendDraft()} onPhoto={(photo) => deliver({ photo })}
          tools={[
            { label: 'Produk', icon: <ShoppingBag size={24} />, onClick: () => setSheet('products') },
            { label: 'Pesanan', icon: <Package size={24} />, onClick: () => setSheet('orders') },
            { label: 'Voucher', icon: <TicketPercent size={24} />, onClick: () => setSheet('vouchers') },
            { label: 'Template', icon: <NotebookPen size={24} />, onClick: () => setSheet('templates') },
          ]} />
      </div>

      <BottomSheet open={sheet !== null} onOpenChange={(open) => { if (!open) setSheet(null); }} title={sheet ? SHEET_TITLE[sheet] : ''}>
        {sheet === 'products' && <ProductSheet onPick={(id, title) => void send({ card: { type: 'product', id }, name: title })} />}
        {sheet === 'vouchers' && <VoucherSheet disabled={sending} onPick={(code) => void send({ card: { type: 'voucher', id: code } })} />}
        {sheet === 'orders' && (!orders ? <Loading /> : orders.length === 0 ? <p className="py-6 text-center text-sm text-neutral-600">Pembeli ini belum pernah memesan.</p> : (
          <div className="divide-y divide-neutral-100">
            {orders.map((o) => <div key={o.id} className="flex items-center gap-3 py-2.5"><OrderLine order={o} />
              <button type="button" disabled={sending} aria-label={`Kirim pesanan ${o.id}`} onClick={() => void send({ card: { type: 'order', id: o.id } })} className={sendButton}>Kirim</button></div>)}
          </div>
        ))}
        {sheet === 'templates' && (
          <div className="divide-y divide-neutral-100">
            {templates && sortTemplates(templates).map((t) => <button key={t.id} type="button" onClick={() => pickTemplate(t)} className="block w-full py-3 text-left text-sm"><span className="block font-medium text-neutral-900">{t.title}</span><span className="line-clamp-2 text-neutral-600">{t.text}</span></button>)}
            {templates?.length === 0 && <p className="py-6 text-center text-sm text-neutral-600">Belum ada template yang cocok.</p>}
            <Link href="/seller/messages/templates" className="block py-3 text-center text-sm text-accent">Kelola template</Link>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}

function ProductSheet({ onPick }: { onPick: (id: string, name: string) => void }) {
  const products = useActiveProductsQuery();
  if (products.isError) return <p role="alert" className="py-6 text-center text-sm text-red-700">Daftar produk belum dapat dimuat.</p>;
  if (!products.data) return <Loading />;
  return <ProductPicker products={products.data} picked={[]} max={1} onToggle={(product) => onPick(product.id, product.name)} />;
}

function VoucherSheet({ disabled, onPick }: { disabled: boolean; onPick: (code: string) => void }) {
  const { vouchers, loading } = useActiveVouchers();
  if (loading) return <Loading />;
  if (!vouchers.length) return <p className="py-6 text-center text-sm text-neutral-600">Belum ada voucher aktif.</p>;
  return (
    <div className="divide-y divide-neutral-100">
      {vouchers.map((voucher) => (
        <div key={voucher.code} className="flex items-center gap-3 py-2.5 text-sm">
          <span className="min-w-0 flex-1"><span className="block font-medium text-neutral-900">{voucher.code} · {voucherLabel(voucher)}</span>
            <span className="block text-xs text-neutral-600">{minSpendLabel(voucher.minSpend)}{scopeLabel(voucher) && ` · ${scopeLabel(voucher)}`}</span></span>
          <button type="button" disabled={disabled} aria-label={`Kirim voucher ${voucher.code}`} onClick={() => onPick(voucher.code)} className={sendButton}>Kirim</button>
        </div>
      ))}
    </div>
  );
}
