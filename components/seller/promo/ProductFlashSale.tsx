'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PromoEditor } from '@/components/seller/promo/PromoEditor';
import { promoGroups } from '@/lib/seller/variantPromo';
import type { Product } from '@/lib/types/product';

/** The flash sale step of one product. A sale shared with other products is changed as a whole. */
export function ProductFlashSale({ product, onChanged }: { product: Product; onChanged: () => void }) {
  const [message, setMessage] = useState('');
  const [now] = useState(() => Date.now());
  const [group] = useState(() => promoGroups([product], 'flash', now)[0] ?? null);
  if (message) return <p role="status" className="rounded-xl bg-accent-soft p-3 text-sm text-accent">{message} <Link href="/seller/flash-sale" className="font-medium underline">Lihat semua flash sale</Link></p>;
  return (
    <div className="grid gap-3">
      <PromoEditor kind="flash" products={[]} group={group?.state === 'ended' ? null : group} fixed={product} onDone={(text) => { setMessage(text); onChanged(); }} />
      <Link href="/seller/flash-sale" className="text-center text-sm text-accent underline">Flash sale untuk beberapa produk sekaligus</Link>
    </div>
  );
}
