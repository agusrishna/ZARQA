'use client';

import { useState } from 'react';
import { ShoppingCart } from 'lucide-react';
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
      <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto flex w-full max-w-3xl gap-2 border-t border-neutral-200 bg-white p-3">
        <button
          onClick={() => openSheet('cart')}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-900 py-3 text-sm font-semibold text-neutral-900"
        >
          <ShoppingCart size={16} />
          Keranjang
        </button>
        <button
          onClick={() => openSheet('buy')}
          className="flex-1 rounded-md bg-neutral-900 py-3 text-sm font-semibold text-white"
        >
          Beli Sekarang
        </button>
      </div>
      <VariantBottomSheet product={product} open={open} mode={mode} onOpenChange={setOpen} />
    </>
  );
}
