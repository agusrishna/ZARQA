'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRole } from '@/lib/auth/useRole';
import { AUDIT_PAGE, useAuditLog } from '@/lib/data/audit';
import { AUDIT_TARGETS, actionLabel, parseTarget, targetHref, targetLabel } from '@/lib/seller/auditLabels';

function AuditFromUrl() {
  const params = useSearchParams();
  const router = useRouter();
  const target = parseTarget(params.get('jenis'));
  const [pages, setPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const { entries, more, error } = useAuditLog(target, pages, refresh);

  return (
    <section className="mx-auto grid grid-cols-1 max-w-4xl gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Log audit</h1>
          <p className="text-sm text-neutral-600">Siapa mengubah apa: produk, HPP, voucher, beranda, peran, retur, dan pembayaran. Disimpan 365 hari.</p>
        </div>
        <label className="text-sm">
          <span className="sr-only">Jenis perubahan</span>
          <select value={target ?? ''} onChange={(e) => { setPages(1); router.replace(e.target.value ? `/seller/audit?jenis=${e.target.value}` : '/seller/audit'); }}
            className="rounded-md border border-neutral-300 bg-white p-2">
            <option value="">Semua jenis</option>
            {AUDIT_TARGETS.map((t) => <option key={t} value={t}>{targetLabel(t)}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!entries && !error && <p role="status" className="text-sm text-neutral-500">Memuat log…</p>}
      {entries && entries.length === 0 && <p className="text-sm text-neutral-600">Belum ada catatan.</p>}
      {entries && entries.length > 0 && (
        <ol className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {entries.map((e) => {
            const href = targetHref(e.targetType, e.targetId);
            return (
              <li key={e.id} className="grid gap-1 p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-neutral-900">
                    <span className="font-medium">Staf {e.actorUid.slice(0, 6)}</span> {actionLabel(e.action).toLowerCase()}{' '}
                    {href ? <Link href={href} className="underline">{e.summary}</Link> : e.summary}
                  </span>
                  <span className="text-xs text-neutral-500">
                    {e.createdMs ? new Date(e.createdMs).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : ''}
                  </span>
                </div>
                <span className="text-xs text-neutral-500">{targetLabel(e.targetType)} · {e.targetId} · UID {e.actorUid}</span>
                {e.changes.length > 0 && (
                  <ul className="text-xs text-neutral-700">
                    {e.changes.map((c, i) => (
                      <li key={i}><span className="font-medium">{c.field}</span>: {c.before ? `${c.before} → ` : ''}{c.after}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex justify-center gap-2">
        <button type="button" onClick={() => setRefresh((n) => n + 1)} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm">Muat ulang</button>
        {more && <button type="button" onClick={() => setPages((n) => n + 1)} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm">Muat {AUDIT_PAGE} lagi</button>}
      </div>
    </section>
  );
}

export default function SellerAuditPage() {
  const { isOwner } = useRole();
  if (!isOwner) return <p className="text-sm text-neutral-700">Log audit hanya untuk owner.</p>;
  return <Suspense fallback={<p role="status" className="text-sm text-neutral-500">Memuat log…</p>}><AuditFromUrl /></Suspense>;
}
