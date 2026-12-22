'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { collection, getCountFromServer, getDocs, limit, orderBy, query, startAfter, where, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useOrdersById } from '@/lib/data/orderLookup';
import { formatRupiah } from '@/lib/format';
import { RETURN_ACTION, RETURN_GROUPS, returnGroup, type ReturnGroup } from '@/lib/seller/returnGroups';
import { returnReason } from '@/lib/returns/claim';
import { formatShippingTime } from '@/lib/shipping/status';
import { returnLabels, type StaffReturn } from '@/lib/types/returns';
import type { Order } from '@/lib/types/order';
import { OrderTabsNav } from '@/components/seller/OrderTabsNav';
import { Avatar, EmptyState, ErrorNote, Loading, PillLink, PillRow, Thumb } from '@/components/seller/SellerUi';
import { cn } from '@/lib/cn';

const pageSize = 20;

function useGroupCounts() {
  return useQuery({
    queryKey: ['return-group-counts'],
    queryFn: async () => Object.fromEntries(await Promise.all(RETURN_GROUPS.filter((g) => g.id !== 'done').map(async (group) => [
      group.id, (await getCountFromServer(query(collection(db, 'return_requests'), where('status', 'in', group.statuses)))).data().count,
    ] as const))) as Record<string, number>,
  });
}

function ReturnCard({ id, item, order }: { id: string; item: StaffReturn; order: Order | null | undefined }) {
  const href = `/seller/returns/${encodeURIComponent(id)}`;
  const next = RETURN_ACTION[item.status] ?? { action: 'Lihat Rincian', urgent: false };
  const first = order?.items[0];
  const buyer = order?.shipping.customer_name ?? 'Pembeli';
  return (
    <article className="rounded-xl bg-white">
      <div className="flex items-center gap-2 px-4 pt-3">
        <Avatar name={buyer} />
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">{buyer}</p>
      </div>
      <p className={cn('px-4 pt-2 text-sm font-medium', next.urgent ? 'text-accent' : 'text-neutral-700')}>{returnLabels[item.status]}</p>
      {first ? (
        <Link href={href} className="flex gap-3 px-4 py-3">
          <Thumb src={first.image} size={64} />
          <span className="min-w-0 flex-1 text-sm">
            <span className="line-clamp-1 text-neutral-900">{first.name}</span>
            <span className="flex justify-between gap-2 text-neutral-600"><span className="truncate">{[first.color, first.size].filter(Boolean).join(', ')}</span><span>×{first.quantity}</span></span>
            {order.items.length > 1 && <span className="text-xs text-neutral-600">+{order.items.length - 1} produk lain</span>}
          </span>
        </Link>
      ) : <p className="px-4 py-3 text-sm text-neutral-600">{order === undefined ? 'Memuat produk…' : 'Rincian produk tidak tersedia.'}</p>}
      {order && <p className="flex justify-between border-t border-neutral-100 px-4 py-2.5 text-sm"><span className="text-neutral-600">Total pesanan</span><strong className="font-semibold text-accent">{formatRupiah(order.financials.total)}</strong></p>}
      <dl className="mx-4 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 rounded-md bg-neutral-100 p-3 text-xs">
        <dt className="text-neutral-600">Alasan</dt><dd className="line-clamp-3 break-words text-neutral-900">{returnReason(item.reason_code)?.label ?? (item.reason || '–')}</dd>
        {item.refund_amount ? <><dt className="text-neutral-600">Refund</dt><dd className="text-neutral-900">{formatRupiah(item.refund_amount)}</dd></> : null}
        {item.respond_due_at && item.status === 'submitted' ? <><dt className="text-neutral-600">Batas respons</dt><dd className="text-neutral-900">{formatShippingTime(item.respond_due_at)}, lalu disetujui otomatis</dd></> : null}
        {item.inspect_due_at && item.status === 'received' ? <><dt className="text-neutral-600">Batas periksa</dt><dd className="text-neutral-900">{formatShippingTime(item.inspect_due_at)}, lalu direfund otomatis</dd></> : null}
        {item.return_shipping && <><dt className="text-neutral-600">Kiriman balik</dt><dd className="break-all text-neutral-900">{item.return_shipping.courier} · {item.return_shipping.waybill}</dd></>}
      </dl>
      <div className="flex justify-end px-4 py-3">
        <Link href={href} className={cn('inline-flex min-h-10 items-center rounded-md px-4 text-sm font-semibold', next.urgent ? 'bg-accent text-white' : 'border border-neutral-300 text-neutral-800')}>{next.action}</Link>
      </div>
      <p className="flex justify-between gap-3 border-t border-neutral-100 px-4 py-3 text-xs text-neutral-600"><span>No. Pesanan</span><span className="truncate font-mono text-neutral-800">{item.order_id || id}</span></p>
    </article>
  );
}

function ReturnList({ group }: { group: ReturnGroup }) {
  const [cursors, setCursors] = useState<QueryDocumentSnapshot[]>([]);
  const [page, setPage] = useState<{ rows: QueryDocumentSnapshot[]; more: boolean }>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const cursor = cursors.at(-1);
    getDocs(query(collection(db, 'return_requests'), where('status', 'in', group.statuses), orderBy('createdAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize + 1)))
      .then((snapshot) => { if (active) setPage({ rows: snapshot.docs.slice(0, pageSize), more: snapshot.size > pageSize }); })
      .catch(() => { if (active) setError('Daftar retur belum dapat dimuat.'); });
    return () => { active = false; };
  }, [cursors, group]);
  // A return request has the same id as its order.
  const orders = useOrdersById(page?.rows.map((row) => row.id) ?? []);

  function navigate(next: QueryDocumentSnapshot[]) {
    setPage(undefined);
    setError('');
    setCursors(next);
  }

  if (error) return <ErrorNote onRetry={() => navigate([...cursors])}>{error}</ErrorNote>;
  if (!page) return <Loading>Memuat retur…</Loading>;
  return (
    <>
      {page.rows.length === 0 && <EmptyState title="Tidak ada retur di sini" />}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {page.rows.map((row) => <ReturnCard key={row.id} id={row.id} item={row.data() as StaffReturn} order={orders[row.id]} />)}
      </div>
      {(cursors.length > 0 || page.more) && (
        <nav aria-label="Halaman retur" className="flex justify-between gap-2 text-sm">
          <button type="button" disabled={!cursors.length} onClick={() => navigate(cursors.slice(0, -1))} className="rounded-md border border-neutral-300 bg-white px-3 py-2 disabled:opacity-40">Sebelumnya</button>
          <button type="button" disabled={!page.more} onClick={() => navigate([...cursors, page.rows[page.rows.length - 1]])} className="rounded-md border border-neutral-300 bg-white px-3 py-2 disabled:opacity-40">Berikutnya</button>
        </nav>
      )}
    </>
  );
}

function ReturnQueue() {
  const group = returnGroup(useSearchParams().get('status'));
  const { data: counts } = useGroupCounts();
  return (
    <div className="mx-auto grid grid-cols-1 max-w-6xl gap-3">
      <h1 className="sr-only">Retur</h1>
      <OrderTabsNav active="returns" />
      <PillRow label="Status retur">
        {RETURN_GROUPS.map((g) => (
          <PillLink key={g.id} href={`/seller/returns?status=${g.id}`} active={g.id === group.id}>{g.label}{counts?.[g.id] ? ` (${counts[g.id]})` : ''}</PillLink>
        ))}
      </PillRow>
      <ReturnList key={group.id} group={group} />
    </div>
  );
}

export default function ReturnQueuePage() {
  return <Suspense fallback={<Loading>Memuat retur…</Loading>}><ReturnQueue /></Suspense>;
}
