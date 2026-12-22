'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useReportWebVitals } from 'next/web-vitals';
import { vitalEvent } from '@/lib/analytics/visitCore';
import { trackVisit } from '@/lib/analytics/visits';

// Kept outside the component: a new function would report every metric again.
function reportVital(metric: { name: string; value: number }) {
  const event = vitalEvent(metric, window.innerWidth);
  if (event) trackVisit(event);
}

// Counts the visit, product views and page speed for the seller's reports.
export function VisitTracker() {
  const pathname = usePathname();
  useReportWebVitals(reportVital);
  useEffect(() => {
    trackVisit({ type: 'visit' });
    const product = pathname.match(/^\/product\/([A-Za-z0-9_-]{1,64})$/);
    if (product) trackVisit({ type: 'product_view', productId: product[1] });
    if (pathname === '/checkout') trackVisit({ type: 'begin_checkout' });
  }, [pathname]);
  return null;
}
