'use client';

import { ErrorScreen } from '@/components/ui/ErrorScreen';

export default function Error({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return <ErrorScreen home="/seller/dashboard" retry={unstable_retry} />;
}
