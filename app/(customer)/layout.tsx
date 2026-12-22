import type { ReactNode } from 'react';
import Script from 'next/script';
import { TopSearchBar } from '@/components/customer/TopSearchBar';
import { CartProvider } from '@/lib/data/cart';
import { BottomNav } from '@/components/customer/BottomNav';
import { AttributionCapture } from '@/components/customer/AttributionCapture';
import { PushRefresh } from '@/components/PushRefresh';
import { VisitTracker } from '@/components/customer/VisitTracker';

const SNAP_JS_SRC =
  process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION === 'true'
    ? 'https://app.midtrans.com/snap/snap.js'
    : 'https://app.sandbox.midtrans.com/snap/snap.js';

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col bg-white">
      {process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY && (
        <Script
          src={SNAP_JS_SRC}
          data-client-key={process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY}
          strategy="afterInteractive"
        />
      )}
      <AttributionCapture />
      <VisitTracker />
      <PushRefresh audience="buyer" />
      <CartProvider>
        <TopSearchBar />
        <main className="flex-1 pb-20 lg:pb-0">{children}</main>
        <BottomNav />
      </CartProvider>
    </div>
  );
}
