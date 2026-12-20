'use client';

import { useEffect } from 'react';
import { captureTouch } from '@/lib/analytics/attribution';

// Remembers the campaign or site that brought the buyer, for the owner's report.
export function AttributionCapture() {
  useEffect(() => { captureTouch(); }, []);
  return null;
}
