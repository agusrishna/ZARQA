'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { cleanCodSettings, COD_DEFAULTS, type CodSettings } from '@/lib/payment/cod';

/** null while loading. */
export function useCodSettings() {
  const [settings, setSettings] = useState<CodSettings | null>(null);
  useEffect(() => onSnapshot(doc(db, 'zarqa_settings', 'cod'),
    (snap) => setSettings(cleanCodSettings(snap.data())), () => setSettings(COD_DEFAULTS)), []);
  return settings;
}
