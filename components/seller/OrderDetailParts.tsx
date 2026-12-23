'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { formatRupiah } from '@/lib/format';
import { orderAmountLines } from '@/lib/orders/amounts';
import { cleanColorImages } from '@/lib/product/colorImages';
import { orderIncome, type RecordedEntry } from '@/lib/seller/orderIncome';
import { Thumb } from '@/components/seller/SellerUi';
import type { Order, OrderItem } from '@/lib/types/order';

const money = (amount: number) => (amount < 0 ? `-${formatRupiah(-amount)}` : formatRupiah(amount));

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 text-sm ${strong ? 'font-semibold text-neutral-900' : muted ? 'text-neutral-500' : 'text-neutral-700'}`}>
      <span>{label}</span><span className="shrink-0">{value}</span>
    </div>
  );
}

/** An ordered item with the photo of its colour, when the product has one. */
export function OrderedItem({ item }: { item: OrderItem }) {
  const [colorPhoto, setColorPhoto] = useState<string>();
  useEffect(() => {
    let current = true;
    getDoc(doc(db, 'products', item.productId))
      .then((snapshot) => { if (current) setColorPhoto(cleanColorImages(snapshot.data()?.colorImages)?.[item.color]); })
      .catch(() => { /* the photo stored with the order is shown */ });
    return () => { current = false; };
  }, [item.productId, item.color]);
  return (
    <li className="flex gap-3 py-2">
      <Thumb src={colorPhoto ?? (item.image || undefined)} size={64} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm text-neutral-900">{item.name}</p>
        <p className="text-xs text-neutral-500">{item.color}, {item.size}</p>
        <p className="mt-1 flex justify-between gap-2 text-sm text-neutral-700"><span>x{item.quantity}</span><span>{formatRupiah(item.price_at_purchase)}</span></p>
      </div>
    </li>
  );
}

/** What the buyer pays; owner and finance also see the recorded costs and what the shop keeps. */
export function PaymentInformation({ order, showCosts }: { order: Order; showCosts: boolean }) {
  const [entries, setEntries] = useState<{ id: string; list: RecordedEntry[] | null }>();
  useEffect(() => {
    if (!showCosts) return;
    return onSnapshot(query(collection(db, 'zarqa_finance_entries'), where('orderId', '==', order.id)),
      (snapshot) => setEntries({ id: order.id, list: snapshot.docs.map((entry) => entry.data() as RecordedEntry) }),
      () => setEntries({ id: order.id, list: null }));
  }, [order.id, showCosts]);

  const list = entries?.id === order.id ? entries.list : undefined;
  const income = list ? orderIncome(order, list) : null;
  // A bill nobody paid has no income to show.
  const earns = ['paid', 'cod', 'refunded'].includes(order.payment.status);
  const cost = (amount: number | null) => (amount === null ? 'Belum tercatat' : money(-amount));

  return (
    <>
      <Line muted label="Subtotal Pesanan" value={money(order.financials.subtotal)} />
      {orderAmountLines(order.financials).map((line) => <Line key={line.label} muted label={line.label} value={money(line.amount)} />)}
      <Line strong label="Pembayaran Pembeli" value={money(order.financials.total)} />
      {showCosts && earns && list === null && <p role="alert" className="mt-2 text-xs text-red-700">Biaya pesanan belum dapat dimuat.</p>}
      {showCosts && earns && income && (
        <div className="mt-2 border-t border-neutral-200 pt-2">
          <Line muted label="Ongkir ke kurir" value={cost(income.courier)} />
          <Line muted label="Biaya Midtrans (perkiraan)" value={cost(income.gatewayFee)} />
          <Line strong label="Total Pesanan" value={money(income.income)} />
          <Line muted label="Penyesuaian Pesanan" value={money(income.adjustment)} />
          <div className="flex justify-between gap-3 pt-1 font-semibold"><span>Jumlah Akhir</span><span className="text-accent">{money(income.final)}</span></div>
        </div>
      )}
    </>
  );
}
