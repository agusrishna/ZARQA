'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { trackVisit } from '@/lib/analytics/visits';

// Counts the visit and product views for the seller's traffic report.
export function VisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    trackVisit({ type: 'visit' });
    const product = pathname.match(/^\/product\/([A-Za-z0-9_-]{1,64})$/);
    if (product) trackVisit({ type: 'product_view', productId: product[1] });
    if (pathname === '/checkout') trackVisit({ type: 'begin_checkout' });
  }, [pathname]);
  return null;
}
