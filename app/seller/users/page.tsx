'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { setUserRole } from '@/lib/functions/callable';
import type { UserProfile, UserRole } from '@/lib/types/stats';

const ROLES: UserRole[] = ['customer', 'warehouse_manager', 'owner'];

export default function UsersPage() {
  const { isOwner, loading } = useRole();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOwner) return;
    return onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map((d) => d.data() as UserProfile));
    });
  }, [isOwner]);

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus Owner.</p>;

  async function handleChangeRole(uid: string, role: UserRole) {
    setSavingUid(uid);
    setError(null);
    try {
      await setUserRole(uid, role);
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
            {users.map((u) => (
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
    </div>
  );
}
