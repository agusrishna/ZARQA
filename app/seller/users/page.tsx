'use client';

import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { createStaffAccount, setUserRoles } from '@/lib/functions/callable';
import { STAFF_ROLE_OPTIONS } from '@/lib/auth/staffRoles';
import type { UserProfile, UserRole } from '@/lib/types/stats';

function assignedRoles(user: UserProfile): UserRole[] {
  return user.roles ?? (user.role && user.role !== 'customer' ? [user.role] : []);
}

function RolePicker({ selected, onChange }: { selected: UserRole[]; onChange: (roles: UserRole[]) => void }) {
  return <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{STAFF_ROLE_OPTIONS.map(({ id, label, description }) => (
    <label key={id} className="flex gap-2 rounded-lg border border-neutral-200 p-3 text-sm">
      <input type="checkbox" checked={selected.includes(id)} onChange={() => onChange(id === 'owner'
        ? (selected.includes(id) ? [] : [id])
        : (selected.includes(id) ? selected.filter((role) => role !== id) : [...selected.filter((role) => role !== 'owner'), id]))} />
      <span><strong className="block">{label}</strong><span className="text-xs text-neutral-600">{description}</span></span>
    </label>
  ))}</div>;
}

export default function UsersPage() {
  const { isOwner, loading } = useRole();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, UserRole[]>>({});
  const [newRoles, setNewRoles] = useState<UserRole[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [setupLink, setSetupLink] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchEmail, setSearchEmail] = useState('');

  useEffect(() => {
    if (!isOwner) return;
    const usersQuery = searchEmail
      ? query(collection(db, 'users'), where('email', '==', searchEmail), limit(1))
      : query(collection(db, 'users'), limit(50));
    return onSnapshot(usersQuery, (snap) => {
      setUsers(snap.docs.map((d) => ({ ...d.data(), uid: d.id }) as UserProfile));
    }, () => setError('Daftar akun tidak dapat dimuat.'));
  }, [isOwner, searchEmail]);

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus Owner.</p>;

  async function handleChangeRole(uid: string, roles: UserRole[]) {
    setSavingUid(uid);
    setError(null);
    try {
      await setUserRoles(uid, roles);
      setDrafts((previous) => { const next = { ...previous }; delete next[uid]; return next; });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah role.');
    } finally {
      setSavingUid(null);
    }
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingUid('create'); setError(null); setSetupLink(null);
    try {
      const result = await createStaffAccount(email, name, newRoles);
      setSetupLink(result.setupLink);
      setEmail(''); setName(''); setNewRoles([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun staf.');
    } finally {
      setSavingUid(null);
    }
  }

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Akun & akses staf</h1>
      <p className="text-sm text-neutral-600">Owner dapat memberi beberapa role pada satu akun. Owner sendiri mencakup semua izin.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <form onSubmit={handleCreate} className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4">
        <h2 className="font-semibold">Buat akun staf</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Nama<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} className="mt-1 block w-full rounded-lg border p-2" /></label>
          <label className="text-sm">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1 block w-full rounded-lg border p-2" /></label>
        </div>
        <RolePicker selected={newRoles} onChange={setNewRoles} />
        <button type="submit" disabled={savingUid !== null || newRoles.length === 0} className="rounded-lg bg-emerald-900 px-4 py-2 text-sm text-white disabled:opacity-50">Buat akun</button>
        {setupLink && <div className="break-all rounded-lg bg-amber-50 p-3 text-sm"><strong>Tautan aktivasi sekali pakai</strong><p>Kirim secara pribadi ke staf. Tautan ini hanya ditampilkan sekarang.</p><a href={setupLink} className="text-emerald-900 underline">{setupLink}</a></div>}
      </form>
      <form onSubmit={(event) => { event.preventDefault(); setSearchEmail(searchInput.trim().toLowerCase()); }} className="flex flex-wrap gap-2">
        <input type="email" aria-label="Cari akun berdasarkan email" placeholder="Cari email akun" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 text-sm" />
        <button type="submit" className="rounded-lg border px-4 py-2 text-sm">Cari</button>
        {searchEmail && <button type="button" onClick={() => { setSearchInput(''); setSearchEmail(''); }} className="rounded-lg border px-4 py-2 text-sm">Semua</button>}
      </form>
      <p className="text-xs text-neutral-500">Daftar awal menampilkan 50 akun. Cari email untuk menemukan akun lain.</p>
      <div className="space-y-3">
        {users.map((u) => {
          const selected = drafts[u.uid] ?? assignedRoles(u);
          const changed = JSON.stringify([...selected].sort()) !== JSON.stringify([...assignedRoles(u)].sort());
          return <div key={u.uid} className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4">
            <div><strong>{u.displayName || 'Tanpa nama'}</strong><p className="text-sm text-neutral-600">{u.email}</p></div>
            {assignedRoles(u).includes('owner') ? (
              <p className="text-xs text-neutral-700" title="Role owner dilindungi dari perubahan di halaman ini">Owner · terlindungi. Pemindahan owner dilakukan lewat skrip transfer.</p>
            ) : (<>
            <RolePicker selected={selected} onChange={(roles) => setDrafts((previous) => ({ ...previous, [u.uid]: roles }))} />
            <button type="button" disabled={!changed || savingUid !== null} onClick={() => handleChangeRole(u.uid, selected)} className="rounded-lg border border-emerald-900 px-4 py-2 text-sm text-emerald-900 disabled:opacity-50">Simpan akses</button>
            </>)}
          </div>;
        })}
      </div>
    </div>
  );
}
