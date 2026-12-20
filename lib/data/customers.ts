'use client';

import { useEffect, useState } from 'react';
import {
  Timestamp, collection, doc, getDoc, getDocs, limit, orderBy, query, where, type DocumentData, type QueryConstraint,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { LOYAL_ORDERS, segmentCutoff, type Segment } from '@/lib/seller/customerSegments';

export const CUSTOMERS_PAGE = 25;

export interface CustomerSummary {
  uid: string;
  name: string;
  phone: string;
  city: string;
  paidOrders: number;
  totalSpent: number;
  returns: number;
  firstPaidMs?: number;
  lastPaidMs?: number;
  lastOrderId?: string;
}

function millis(value: unknown) {
  return value instanceof Timestamp ? value.toMillis() : undefined;
}

function toSummary(uid: string, data: DocumentData): CustomerSummary {
  return {
    uid,
    name: typeof data.name === 'string' ? data.name : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    city: typeof data.city === 'string' ? data.city : '',
    paidOrders: typeof data.paidOrders === 'number' ? data.paidOrders : 0,
    totalSpent: typeof data.totalSpent === 'number' ? data.totalSpent : 0,
    returns: typeof data.returns === 'number' ? data.returns : 0,
    firstPaidMs: millis(data.firstPaidAt),
    lastPaidMs: millis(data.lastPaidAt),
    lastOrderId: typeof data.lastOrderId === 'string' ? data.lastOrderId : undefined,
  };
}

function constraints(segment: Segment | null, nowMs: number): QueryConstraint[] {
  if (segment === 'loyal') return [where('paidOrders', '>=', LOYAL_ORDERS), orderBy('paidOrders', 'desc')];
  const cutoff = segment ? segmentCutoff(segment, nowMs) : null;
  if (cutoff) return [where(cutoff.field, cutoff.op, Timestamp.fromMillis(cutoff.ms)), orderBy(cutoff.field, 'desc')];
  return [orderBy('lastPaidAt', 'desc')];
}

export function useCustomers(segment: Segment | null, pages: number, nowMs: number) {
  const key = `${segment ?? 'all'}:${pages}:${nowMs}`;
  const [state, setState] = useState<{ key?: string; customers?: CustomerSummary[]; more?: boolean; error?: string }>({});
  useEffect(() => {
    let active = true;
    const size = pages * CUSTOMERS_PAGE;
    getDocs(query(collection(db, 'zarqa_customers'), ...constraints(segment, nowMs), limit(size + 1)))
      .then((snap) => {
        if (!active) return;
        setState({ key, customers: snap.docs.slice(0, size).map((d) => toSummary(d.id, d.data())), more: snap.docs.length > size });
      })
      .catch(() => { if (active) setState({ key, error: 'Daftar pelanggan belum dapat dimuat.' }); });
    return () => { active = false; };
  }, [key, segment, pages, nowMs]);
  return state.key === key ? state : {};
}

export interface CustomerOrder {
  id: string;
  status: string;
  total: number;
  createdMs?: number;
  returnStatus?: string;
}

export function useCustomerDetail(uid: string) {
  const [state, setState] = useState<{ uid?: string; summary?: CustomerSummary | null; orders?: CustomerOrder[]; error?: string }>({});
  useEffect(() => {
    let active = true;
    Promise.all([
      getDoc(doc(db, 'zarqa_customers', uid)),
      getDocs(query(collection(db, 'orders'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(20))),
    ]).then(([summary, orders]) => {
      if (!active) return;
      setState({
        uid,
        summary: summary.exists() ? toSummary(summary.id, summary.data()) : null,
        orders: orders.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            status: typeof data.status === 'string' ? data.status : '',
            total: typeof data.financials?.total === 'number' ? data.financials.total : 0,
            createdMs: millis(data.createdAt),
            returnStatus: typeof data.return_request?.status === 'string' ? data.return_request.status : undefined,
          };
        }),
      });
    }).catch(() => { if (active) setState({ uid, error: 'Data pelanggan belum dapat dimuat.' }); });
    return () => { active = false; };
  }, [uid]);
  return state.uid === uid ? state : {};
}
