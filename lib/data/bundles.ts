'use client';

import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { BUNDLE_MAX_ACTIVE, validBundle, type Bundle } from '@/lib/product/bundles';

// Active bundles for the checkout total. Empty while loading or on error, so
// the server's total (which counts them) asks the buyer to confirm again.
export function useActiveBundles() {
  const [state, setState] = useState<{ bundles: Bundle[]; ready: boolean }>({ bundles: [], ready: false });
  useEffect(() => onSnapshot(
    query(collection(db, 'zarqa_bundles'), where('isActive', '==', true), limit(BUNDLE_MAX_ACTIVE)),
    (snap) => setState({ bundles: snap.docs.flatMap((d) => validBundle(d.id, d.data()) ?? []), ready: true }),
    () => setState({ bundles: [], ready: true }),
  ), []);
  return state;
}
