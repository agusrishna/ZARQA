'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, startAfter, where, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { activeReturnStatuses, returnLabels, type StaffReturn } from '@/lib/types/returns';

const pageSize = 20;

export default function ReturnQueue() {
  const [cursors, setCursors] = useState<QueryDocumentSnapshot[]>([]);
  const [page, setPage] = useState<{rows: QueryDocumentSnapshot[]; more: boolean}>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const cursor = cursors.at(-1);
    const filters = [where('status', 'in', activeReturnStatuses), orderBy('createdAt', 'desc'), limit(pageSize + 1)];
    const q = query(collection(db, 'return_requests'), ...filters, ...(cursor ? [startAfter(cursor)] : []));
    getDocs(q).then(snapshot => {
      if (active) setPage({rows:snapshot.docs.slice(0,pageSize),more:snapshot.size>pageSize});
    }).catch(() => { if (active) setError('Antrean retur belum dapat dimuat.'); });
    return () => { active = false; };
  },[cursors]);

  function navigate(next: QueryDocumentSnapshot[]) {
    setPage(undefined);
    setError('');
    setCursors(next);
  }

  return (
    <section className="mx-auto grid max-w-3xl gap-3">
      <h1 className="text-xl font-semibold">Antrean retur</h1>
      {error ? <p role="alert">{error}</p> : !page ? <p role="status">Memuat antrean…</p> : <>
        {page.rows.length === 0 && <p>Tidak ada retur aktif di halaman ini.</p>}
        {page.rows.map(snapshot=>{
          const item=snapshot.data() as StaffReturn;
          return <article key={snapshot.id} className="flex flex-wrap justify-between gap-2 rounded border bg-white p-3">
            <Link className="break-all underline" href={`/seller/returns/${encodeURIComponent(snapshot.id)}`}>{snapshot.id}</Link>
            <span>{returnLabels[item.status]}</span>
          </article>;
        })}
        <nav aria-label="Halaman antrean retur" className="flex gap-4">
          {cursors.length>0 && <button onClick={()=>navigate(cursors.slice(0,-1))}>Sebelumnya</button>}
          {page.more && <button onClick={()=>navigate([...cursors,page.rows[page.rows.length-1]])}>Berikutnya</button>}
        </nav>
      </>}
    </section>
  );
}
