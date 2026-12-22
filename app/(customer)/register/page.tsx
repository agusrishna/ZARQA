'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });

      // No `role` field here — the Firestore rule rejects a self-create that
      // sets it. New accounts default to `customer` until staff promote them
      // via set_user_role.
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        email,
        displayName: name,
        addresses: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftar.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] flex-col justify-center px-6 py-10">
      <div className="mx-auto w-full max-w-sm">
        <p className="text-center text-2xl font-extrabold tracking-tight text-neutral-900">ZARQA</p>
        <h1 className="mt-1 text-center text-sm text-neutral-500">Buat akun baru</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <Input required placeholder="Nama Lengkap" value={name} onChange={(e) => setName(e.target.value)} />
          <Input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input
            type="password"
            required
            minLength={6}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? 'Memproses...' : 'Daftar'}
          </Button>
          <p className="text-center text-xs text-neutral-500">
            Dengan mendaftar, kamu menyetujui <Link href="/syarat-ketentuan" className="underline">Syarat dan Ketentuan</Link> dan sudah membaca <Link href="/privasi" className="underline">Kebijakan Privasi</Link>.
          </p>
        </form>
        <p className="mt-4 text-center text-sm text-neutral-500">
          Sudah punya akun? <a href="/login" className="font-semibold text-neutral-900 underline">Masuk</a>
        </p>
      </div>
    </div>
  );
}
