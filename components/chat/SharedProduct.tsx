'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { productIds, stripProductLinks } from '@/lib/chat/room';
import { formatRupiah } from '@/lib/format';
import { payRange } from '@/lib/product/flashSale';
import type { Product } from '@/lib/types/product';

export interface ChatProduct { name: string; image?: string; price: number }

/** A product mentioned in a chat; null when it cannot be shown. */
export function useChatProduct(productId: string | undefined) {
  const [state, setState] = useState<{ id?: string; product?: ChatProduct | null }>({});
  useEffect(() => {
    if (!productId) return;
    let live = true;
    getDoc(doc(db, 'products', productId)).then(snap => {
      if (!live) return;
      const data = snap.data();
      setState({ id: productId, product: data ? { name: String(data.name ?? ''), image: data.images?.[0], price: payRange(data as Product, Date.now()).min } : null });
    }, () => { if (live) setState({ id: productId, product: null }); });
    return () => { live = false; };
  }, [productId]);
  return state.id === productId ? state.product : undefined;
}

export function SharedProduct({ productId }: { productId: string }) {
  const product = useChatProduct(productId);
  if (!product) return <span className="block text-xs text-neutral-600">{product === null ? 'Produk sudah tidak tersedia.' : 'Memuat produk…'}</span>;
  return (
    <Link href={`/product/${encodeURIComponent(productId)}`} className="mt-1 flex w-64 max-w-full gap-2 rounded-lg border border-neutral-200 bg-white p-2 text-left">
      <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded bg-neutral-100">
        {product.image && <Image src={product.image} alt="" fill sizes="48px" className="object-cover" />}
      </span>
      <span className="min-w-0 text-xs">
        <span className="line-clamp-2 text-neutral-800">{product.name}</span>
        <span className="font-semibold text-accent">{formatRupiah(product.price)}</span>
      </span>
    </Link>
  );
}

/** Message words, with linked products shown as cards instead of addresses. */
export function MessageText({ text }: { text: string }) {
  const ids = productIds(text);
  return (
    <>
      <span className="block whitespace-pre-wrap break-words text-neutral-900">{ids.length ? stripProductLinks(text) : text}</span>
      {ids.map(id => <SharedProduct key={id} productId={id} />)}
    </>
  );
}
