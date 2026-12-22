'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { ChevronRight } from 'lucide-react';
import { auth } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { PushSwitch } from '@/components/PushSwitch';
import { forgetDevice } from '@/lib/push/device';
import { NotificationSettings } from '@/components/customer/NotificationSettings';

const ACCOUNT = [
  { href: '/profile/addresses', label: 'Alamat Saya' },
  { href: '/profile/vouchers', label: 'Voucher Saya' },
  { href: '/profile/points', label: 'Poin Saya' },
];

const HELP = [
  { href: '/bantuan', label: 'Pusat Bantuan' },
  { href: '/bantuan#kebijakan', label: 'Kebijakan Pengembalian' },
  { href: '/privasi', label: 'Kebijakan Privasi' },
  { href: '/syarat-ketentuan', label: 'Syarat dan Ketentuan' },
];

function Group({ title, items }: { title: string; items: Array<{ href: string; label: string }> }) {
  return (
    <section aria-label={title}>
      <h2 className="px-4 pb-1 pt-4 text-xs font-medium text-neutral-500">{title}</h2>
      <div className="divide-y divide-neutral-100 bg-white">
        {items.map(item => (
          <Link key={item.href} href={item.href} className="flex items-center justify-between px-4 py-3.5 text-sm text-neutral-900">
            {item.label}
            <ChevronRight size={16} className="text-neutral-400" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Shopee's "Pengaturan Akun": account details, notifications, help, and sign out. */
export default function AccountSettingsPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat…</p>;
  if (!user) {
    return <p className="p-6 text-center text-sm text-neutral-500"><Link href="/login" className="underline">Masuk</Link> untuk mengatur akun.</p>;
  }

  async function handleSignOut() {
    await fetch('/api/session', { method: 'DELETE' });
    await forgetDevice();
    await signOut(auth);
    router.push('/');
  }

  return (
    <div className="min-h-full bg-neutral-100 pb-6">
      <h1 className="bg-white p-4 text-lg font-semibold text-neutral-900">Pengaturan Akun</h1>
      <section aria-label="Akun" className="mt-3 bg-white px-4 py-3 text-sm">
        <p className="font-medium text-neutral-900">{user.displayName || 'Pengguna ZARQA'}</p>
        {user.email && <p className="text-neutral-500">{user.email}</p>}
      </section>
      <Group title="Akun Saya" items={ACCOUNT} />
      <section aria-label="Notifikasi">
        <h2 className="px-4 pb-1 pt-4 text-xs font-medium text-neutral-500">Notifikasi</h2>
        <div className="grid gap-3 bg-white p-4"><PushSwitch uid={user.uid} audience="buyer" /><NotificationSettings uid={user.uid} /></div>
      </section>
      <Group title="Bantuan" items={HELP} />
      <div className="p-4">
        <button type="button" onClick={handleSignOut} className="w-full rounded-md border border-neutral-300 bg-white py-3 text-sm font-semibold text-neutral-900">
          Keluar
        </button>
        <Link href="/profile/settings/hapus-akun" className="mt-4 block text-center text-sm text-neutral-500 underline">Hapus akun</Link>
      </div>
    </div>
  );
}
