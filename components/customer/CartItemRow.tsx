'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { doc, onSnapshot } from 'firebase/firestore';
import { Trash2 } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import type { CartItem } from '@/lib/types/cart';
import type { Product } from '@/lib/types/product';
import { availableStock } from '@/lib/types/product';
import { formatRupiah } from '@/lib/format';

export function CartItemRow({
  item,
  onToggle,
  onQtyChange,
  onRemove,
}: {
  item: CartItem;
  onToggle: (selected: boolean) => void;
  onQtyChange: (delta: -1 | 1, maxQuantity: number) => void;
  onRemove: () => void;
}) {
  const [stock, setStock] = useState<number | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'products', item.productId), (snap) => {
      const product = snap.data() as Omit<Product, 'id'> | undefined;
      const variant = product?.variants.find((v) => v.sku === item.sku);
      setStock(product?.isActive && variant ? availableStock(variant) : 0);
    });
    return unsub;
  }, [item.productId, item.sku]);

  const maxQty = stock ?? item.quantity;
  const outOfStock = stock !== null && stock <= 0;

  return (
    <div role="group" aria-label={item.name + ", " + item.color + ", " + item.size} className="flex gap-3 border-b border-neutral-100 p-4">
      <input
        type="checkbox"
        checked={item.selected}
        aria-label="Pilih produk"
        onChange={e => onToggle(e.target.checked)}
        disabled={outOfStock && !item.selected}
        className="mt-1 h-4 w-4 accent-neutral-900"
      />
      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-md bg-neutral-100">
        {item.image && <Image src={item.image} alt={item.name} fill sizes="80px" className="object-cover" />}
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <p className="line-clamp-2 text-sm text-neutral-800">{item.name}</p>
        <p className="text-xs text-neutral-500">{item.color}, {item.size}</p>
        {outOfStock ? (
          <p className="text-xs font-semibold text-accent">Stok habis</p>
        ) : (
          <p className="text-sm font-semibold text-neutral-900">{formatRupiah(item.price)}</p>
        )}
        <div className="mt-1 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              aria-label="Kurangi jumlah"
              onClick={() => onQtyChange(-1, maxQty)}
              disabled={item.quantity <= 1}
              className="h-6 w-6 rounded-full border border-neutral-300 text-neutral-700"
            >
              −
            </button>
            <span className="w-5 text-center text-sm">{item.quantity}</span>
            <button
              aria-label="Tambah jumlah"
              onClick={() => onQtyChange(1, maxQty)}
              disabled={item.quantity >= maxQty}
              className="h-6 w-6 rounded-full border border-neutral-300 text-neutral-700 disabled:opacity-30"
            >
              +
            </button>
          </div>
          <button onClick={onRemove} aria-label="Hapus" className="text-neutral-400">
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
