'use client';

import { useEffect } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { refreshDevice } from '@/lib/push/device';
import type { PushAudience } from '@/lib/push/support';

export function PushRefresh({ audience }: { audience: PushAudience }) {
  const uid = useAuth().user?.uid;
  useEffect(() => { if (uid) refreshDevice(uid, audience).catch(() => undefined); }, [uid, audience]);
  return null;
}
