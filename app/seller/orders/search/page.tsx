'use client';

import { useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { Search } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { OrderCard } from '@/components/seller/OrderCard';
import { EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';
import type { Order } from '@/lib/types/order';

const currentSeconds = () => Math.floor(Date.now() / 1000);

// Exact order number or waybill; both are what a parcel or a buyer's message shows.
async function findOrders(term: string): Promise<Order[]> {
  const byId = term.includes('/') || term === '.' || term === '..' ? null : await getDoc(doc(db, 'orders', term));
  if (byId?.exists()) return [{ id: byId.id, ...(byId.data() as Omit<Order, 'id'>) }];
  const byWaybill = await getDocs(query(collection(db, 'orders'), where('shipping.waybill_number', '==', term), limit(5)));
  return byWaybill.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
}

export default function SellerOrderSearchPage() {
  const { hasRole } = useRole();
  const [term, setTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ term: string; orders: Order[]; at: number }>();

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = term.trim();
    if (!clean || clean.length > 128) return;
    setSearching(true);
    setError('');
    try {
      setResult({ term: clean, orders: await findOrders(clean), at: currentSeconds() });
    } catch {
      setError('Pencarian belum berhasil. Coba lagi.');
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="mx-auto grid grid-cols-1 max-w-2xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Cari pesanan</h1>
      <form onSubmit={search} role="search" className="flex items-center gap-2 rounded-lg bg-white pl-3">
        <Search size={18} className="shrink-0 text-neutral-500" aria-hidden="true" />
        <label className="min-w-0 flex-1"><span className="sr-only">Nomor pesanan atau resi</span>
          <input autoFocus value={term} onChange={(event) => setTerm(event.target.value)} maxLength={128} autoComplete="off" placeholder="Nomor pesanan atau resi lengkap" className="w-full bg-transparent py-3 text-base text-neutral-900 outline-none" />
        </label>
        <button type="submit" disabled={!term.trim() || searching} className="m-1 min-h-10 rounded-md bg-accent px-4 text-sm font-semibold text-white disabled:opacity-40">Cari</button>
      </form>
      {searching ? <Loading>Mencari…</Loading> : error ? <ErrorNote>{error}</ErrorNote> : result && (
        result.orders.length === 0 ? <EmptyState title="Pesanan tidak ditemukan">Periksa lagi “{result.term}”. Nomornya harus lengkap dan sama persis.</EmptyState>
          : result.orders.map((order) => <OrderCard key={order.id} order={order} nowSeconds={result.at} canChat={hasRole('operations', 'customer_support')} />)
      )}
    </div>
  );
}
