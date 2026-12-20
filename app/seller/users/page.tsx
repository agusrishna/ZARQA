'use client';

import { useEffect, useState } from 'react';
import {
  collection, documentId, getDocs, limit, orderBy, query, startAfter,
  type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { setUserRole } from '@/lib/functions/callable';
import type { UserProfile, UserRole } from '@/lib/types/stats';

const ROLES: UserRole[] = ['customer', 'warehouse_manager', 'owner'];
const PAGE_SIZE = 25;

export default function UsersPage() {
  const { isOwner, loading } = useRole();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [pageStarts, setPageStarts] = useState<Array<QueryDocumentSnapshot<DocumentData> | null>>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    async function loadPage() {
      setLoadingPage(true);
      setLoadError(false);
      try {
        const cursor = pageStarts[pageIndex];
        const constraints = [orderBy(documentId()), ...(cursor ? [startAfter(cursor)] : []), limit(PAGE_SIZE + 1)];
        const snap = await getDocs(query(collection(db, 'users'), ...constraints));
        if (cancelled) return;
        const visible = snap.docs.slice(0, PAGE_SIZE);
        setUsers(visible.map((d) => ({ ...d.data(), uid: d.id } as UserProfile)));
        setHasNext(snap.docs.length > PAGE_SIZE);
        setNextCursor(visible.at(-1) ?? null);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    }
    void loadPage();
    return () => { cancelled = true; };
  }, [isOwner, pageIndex, pageStarts, reloadKey]);

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus Owner.</p>;

  async function handleChangeRole(uid: string, role: UserRole) {
    setSavingUid(uid);
    setError(null);
    try {
      await setUserRole(uid, role);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah role.');
    } finally {
      setSavingUid(null);
    }
  }

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-neutral-900">Pengguna & Role</h1>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <p className="text-xs text-neutral-600">Maksimal {PAGE_SIZE} pengguna per halaman. Perubahan role muncul setelah daftar dimuat ulang.</p>
      {loadError && <p role="alert" className="text-sm text-red-700">Daftar pengguna gagal dimuat. <button type="button" className="underline" onClick={() => setReloadKey((key) => key + 1)}>Coba lagi</button></p>}
      {loadingPage && <p role="status" className="text-sm text-neutral-600">Memuat pengguna…</p>}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="p-3">Nama</th>
              <th className="p-3">Email</th>
              <th className="p-3">Role</th>
            </tr>
          </thead>
          <tbody>
            {!loadingPage && !loadError && users.length === 0 && (
              <tr><td colSpan={3} className="p-4 text-center text-neutral-600">Belum ada pengguna pada halaman ini.</td></tr>
            )}
            {!loadingPage && !loadError && users.map((u) => (
              <tr key={u.uid} className="border-t border-neutral-100">
                <td className="p-3">{u.displayName}</td>
                <td className="p-3">{u.email}</td>
                <td className="p-3">
                  {u.role === 'owner' ? (
                    <span className="text-xs text-neutral-700" title="Role owner dilindungi dari perubahan di halaman ini">owner · terlindungi</span>
                  ) : (
                    <select
                      value={u.role ?? 'customer'}
                      disabled={savingUid === u.uid}
                      onChange={(e) => handleChangeRole(u.uid, e.target.value as UserRole)}
                      aria-label={`Role ${u.email}`}
                      className="rounded-md border border-neutral-300 p-1.5 text-xs"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span>Halaman {pageIndex + 1}</span>
        <div className="flex gap-2">
          <button type="button" disabled={pageIndex === 0 || loadingPage} onClick={() => setPageIndex((index) => index - 1)} className="rounded-md border border-neutral-300 px-3 py-1.5 disabled:opacity-50">Sebelumnya</button>
          <button type="button" disabled={!hasNext || !nextCursor || loadingPage || loadError} onClick={() => {
            if (!nextCursor) return;
            setPageStarts((starts) => [...starts.slice(0, pageIndex + 1), nextCursor]);
            setPageIndex((index) => index + 1);
          }} className="rounded-md border border-neutral-300 px-3 py-1.5 disabled:opacity-50">Berikutnya</button>
        </div>
      </div>
    </div>
  );
}
