'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import { forgetDevice } from '@/lib/push/device';
import { auth } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { BLOCK_REASONS, requestDeletion, useDeletionRequest, withdrawDeletion } from '@/lib/data/accountDeletion';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

const SETTLED = ['Tidak ada pesanan yang berjalan', 'Tidak ada retur, refund, atau pembayaran yang masih diproses', 'Masa pengajuan retur sudah lewat', 'COD tidak sedang ditutup karena paket tidak diterima'];
const REMOVED = ['Profil dan semua alamat', 'Keranjang, favorit, dan notifikasi', 'Poin ZARQA, tidak bisa dikembalikan', 'Chat dan foto yang kamu kirim'];

export default function DeleteAccountPage() {
  const router = useRouter();
  const { user, roles, loading } = useAuth();
  const request = useDeletionRequest(user?.uid);
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef(false);
  const status = request?.status;

  useEffect(() => {
    if (status === 'pending' || status === 'processing') waiting.current = true;
    if ((status === 'done' || status === 'photos') && waiting.current) {
      waiting.current = false;
      fetch('/api/session', { method: 'DELETE' }).catch(() => {})
        .then(forgetDevice).then(() => signOut(auth)).then(() => router.replace('/'));
    }
  }, [status, router]);

  if (loading || (user && request === undefined)) return <p role="status" className="p-6 text-center text-neutral-500">Memuat…</p>;
  if (!user) return <p className="p-6 text-center text-sm text-neutral-500"><Link href="/login" className="underline">Masuk</Link> untuk menghapus akun.</p>;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setPassword('');
    } catch (err) {
      const code = err instanceof FirebaseError ? err.code : '';
      setError(code === 'auth/wrong-password' || code === 'auth/invalid-credential' ? 'Password salah.'
        : code === 'auth/too-many-requests' ? 'Terlalu banyak percobaan. Coba lagi nanti.'
          : 'Permintaan belum terkirim. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  if (roles.length) {
    return (
      <div className="space-y-4 p-4 text-sm text-neutral-700">
        <h1 className="text-lg font-semibold text-neutral-900">Hapus Akun</h1>
        <p role="status">{BLOCK_REASONS.staff}</p>
      </div>
    );
  }

  if (status === 'pending' || status === 'processing') {
    return (
      <div className="space-y-4 p-4 text-sm text-neutral-700">
        <h1 className="text-lg font-semibold text-neutral-900">Hapus Akun</h1>
        <p role="status">Permintaanmu sudah diterima. Kami periksa dulu apakah semua urusan sudah selesai. Kalau sudah, akun dihapus dalam sekitar 15 menit dan kamu keluar otomatis. Selama menunggu, akun ini tidak bisa membuat pesanan.</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {status === 'pending' && <Button disabled={busy} onClick={() => run(() => withdrawDeletion(user.uid))} className="w-full">Batalkan permintaan</Button>}
      </div>
    );
  }

  return (
    <form className="space-y-4 p-4 text-sm text-neutral-700" onSubmit={(event) => { event.preventDefault(); void run(() => requestDeletion(user, password)); }}>
      <h1 className="text-lg font-semibold text-neutral-900">Hapus Akun</h1>
      {status === 'blocked' && (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
          Akun belum bisa dihapus. {BLOCK_REASONS[request?.reason ?? ''] ?? 'Hubungi kami untuk bantuan.'}
        </p>
      )}
      <div>
        <p>Akun hanya bisa dihapus kalau semuanya sudah selesai:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">{SETTLED.map((item) => <li key={item}>{item}</li>)}</ul>
      </div>
      <div>
        <p>Yang dihapus dan tidak bisa dikembalikan:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">{REMOVED.map((item) => <li key={item}>{item}</li>)}</ul>
      </div>
      <p>Catatan pesanan tetap disimpan untuk pembukuan tanpa nama, nomor telepon, dan alamat jalan. Setelah akun dihapus, kamu tidak bisa lagi melihat pesanan lama.</p>
      <p><Link href="/privasi" className="text-accent underline">Baca Kebijakan Privasi</Link></p>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 accent-accent" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        Saya mengerti akun ini dihapus permanen.
      </label>
      <label className="block space-y-1">
        <span className="font-medium text-neutral-900">Password akun</span>
        <Input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <Button type="submit" disabled={busy || !agreed || !password} className="w-full">{busy ? 'Memproses…' : 'Hapus akun saya'}</Button>
    </form>
  );
}
