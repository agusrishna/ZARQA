'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MessageCircle, ShoppingCart } from 'lucide-react';
import type { Product } from '@/lib/types/product';
import { VariantBottomSheet } from '@/components/customer/VariantBottomSheet';

export function StickyBuyBar({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'cart' | 'buy'>('buy');

  function openSheet(nextMode: 'cart' | 'buy') {
    setMode(nextMode);
    setOpen(true);
  }

  return (
    <>
      <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto flex h-[calc(3.5rem+env(safe-area-inset-bottom))] w-full max-w-3xl border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] text-xs">
        <Link href={`/chat/toko?produk=${encodeURIComponent(product.id)}`} className="flex w-16 flex-col items-center justify-center gap-0.5 text-accent"><MessageCircle size={20} aria-hidden="true" />Chat</Link>
        <button type="button" onClick={() => openSheet('cart')} className="flex w-24 flex-col items-center justify-center gap-0.5 border-l border-neutral-200 text-accent">
          <ShoppingCart size={20} aria-hidden="true" />+ Keranjang
        </button>
        <button type="button" onClick={() => openSheet('buy')} className="flex-1 bg-accent text-sm font-semibold text-white">Beli Sekarang</button>
      </div>
      <VariantBottomSheet product={product} open={open} mode={mode} onOpenChange={setOpen} />
    </>
  );
}
