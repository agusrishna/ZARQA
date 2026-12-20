'use client';

import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { Package, MapPin, Heart, Ticket, Coins, LogOut, ChevronRight } from 'lucide-react';
import { auth } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';

const menu = [
  { href: '/orders', label: 'Pesanan Saya', icon: Package },
  { href: '/profile/addresses', label: 'Alamat Saya', icon: MapPin },
  { href: '/wishlist', label: 'Wishlist', icon: Heart },
  { href: '/profile/vouchers', label: 'Voucher Saya', icon: Ticket },
  { href: '/profile/points', label: 'Poin Saya', icon: Coins },
];

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  if (!loading && !user) {
    return (
      <p className="p-6 text-center text-sm text-neutral-500">
        <a href="/login" className="font-semibold text-neutral-900 underline">Masuk</a> untuk melihat profil Anda.
      </p>
    );
  }

  async function handleSignOut() {
    await fetch('/api/session', { method: 'DELETE' });
    await signOut(auth);
    router.push('/');
  }

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-neutral-200 p-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-900 text-lg font-bold text-white">
          {(user?.displayName ?? user?.email ?? '?').charAt(0).toUpperCase()}
        </div>
        <div>
          <p className="font-semibold text-neutral-900">{user?.displayName || 'Pengguna ZARQA'}</p>
          <p className="text-sm text-neutral-500">{user?.email}</p>
        </div>
      </div>

      <div className="divide-y divide-neutral-100">
        {menu.map(({ href, label, icon: Icon }) => (
          <a key={href} href={href} className="flex items-center gap-3 px-4 py-3.5 text-sm text-neutral-800">
            <Icon size={18} className="text-neutral-500" />
            <span className="flex-1">{label}</span>
            <ChevronRight size={16} className="text-neutral-400" />
          </a>
        ))}
        <button onClick={handleSignOut} className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm text-accent">
          <LogOut size={18} />
          Keluar
        </button>
      </div>
    </div>
  );
}
