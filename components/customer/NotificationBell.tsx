'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { unreadBadge, useUnreadNotificationCount } from '@/lib/data/notifications';

export function NotificationBell() {
  const { user } = useAuth();
  const unread = useUnreadNotificationCount(user?.uid);
  if (!user) return null;
  const label = unread > 0 ? `Notifikasi, ${unreadBadge(unread)} belum dibaca` : 'Notifikasi';

  return (
    <Link href="/notifications" aria-label={label} className="relative shrink-0 p-1 text-white">
      <Bell size={20} />
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold leading-none text-white">
          {unreadBadge(unread)}
        </span>
      )}
    </Link>
  );
}
