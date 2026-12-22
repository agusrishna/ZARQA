'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import { ChevronDown } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import type { CartItem } from '@/lib/types/cart';
import type { Product, ProductVariant } from '@/lib/types/product';
import { availableStock } from '@/lib/types/product';
import { effectivePrice } from '@/lib/product/flashSale';
import { preorderDays } from '@/lib/product/preorder';
import { formatRupiah } from '@/lib/format';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';

export type VariantChoice = Pick<CartItem, 'sku' | 'size' | 'color' | 'price'>;

function VariantSheet({ product, item, open, onOpenChange, onPick }: {
  product: Product; item: CartItem; open: boolean; onOpenChange: (open: boolean) => void; onPick: (choice: VariantChoice) => void;
}) {
  const [size, setSize] = useState(item.size);
  const [color, setColor] = useState(item.color);
  // When the sheet opened; the server sets the final price at checkout.
  const [shownAt] = useState(() => Date.now());
  const sizes = useMemo(() => [...new Set(product.variants.map(v => v.size))], [product.variants]);
  const colors = useMemo(() => [...new Set(product.variants.map(v => v.color))], [product.variants]);
  const find = (s: string, c: string) => product.variants.find(v => v.size === s && v.color === c);
  const picked = find(size, color);
  const pickedStock = picked ? availableStock(picked) : 0;
  const pickedPrice = picked ? effectivePrice(product, shownAt, picked) : null;

  const chip = (label: string, active: boolean, variant: ProductVariant | undefined, onClick: () => void) => {
    const empty = !variant || availableStock(variant) <= 0;
    return (
      <button key={label} type="button" onClick={onClick} aria-pressed={active}
        className={`rounded-md border px-3 py-1.5 text-sm ${active ? 'border-accent bg-accent-soft text-accent' : 'border-neutral-300 text-neutral-800'} ${empty ? 'opacity-40' : ''}`}>
        {label}
      </button>
    );
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Ubah Variasi"
      footer={
        <Button className="w-full" disabled={!picked || pickedStock <= 0}
          onClick={() => { if (picked && pickedPrice !== null) onPick({ sku: picked.sku, size: picked.size, color: picked.color, price: pickedPrice }); }}>
          {picked && pickedStock <= 0 ? 'Stok habis' : 'Konfirmasi'}
        </Button>
      }>
      <div className="space-y-4 text-sm">
        <div className="flex gap-3">
          <div className="relative h-20 w-20 overflow-hidden rounded-md bg-neutral-100">
            {product.images[0] && <Image src={product.images[0]} alt="" fill sizes="80px" className="object-cover" />}
          </div>
          <div>
            <p className="font-semibold text-accent">{pickedPrice !== null ? formatRupiah(pickedPrice) : 'Kombinasi tidak tersedia'}</p>
            <p className="text-neutral-500">Stok: {picked ? pickedStock : '-'}</p>
          </div>
        </div>
        <div>
          <p className="mb-2 font-medium text-neutral-900">Warna</p>
          <div className="flex flex-wrap gap-2">{colors.map(c => chip(c, c === color, find(size, c), () => setColor(c)))}</div>
        </div>
        <div>
          <p className="mb-2 font-medium text-neutral-900">Ukuran</p>
          <div className="flex flex-wrap gap-2">{sizes.map(s => chip(s, s === size, find(s, color), () => setSize(s)))}</div>
        </div>
      </div>
    </BottomSheet>
  );
}

/** One cart line, Shopee style: checkbox, photo, variation chip, price and a boxed stepper. */
export function CartItemRow({
  item,
  onToggle,
  onQtyChange,
  onChangeVariant,
  onStock,
}: {
  item: CartItem;
  onToggle: (selected: boolean) => void;
  onQtyChange: (delta: -1 | 1, maxQuantity: number) => void;
  onChangeVariant: (choice: VariantChoice) => void;
  onStock?: (stock: number) => void;
}) {
  const [product, setProduct] = useState<Product | null>(null);
  const [stock, setStock] = useState<number | null>(null);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'products', item.productId), (snap) => {
      const data = snap.data() as Omit<Product, 'id'> | undefined;
      const variant = data?.variants.find((v) => v.sku === item.sku);
      const left = data?.isActive && variant ? availableStock(variant) : 0;
      setProduct(data ? { ...data, id: snap.id } as Product : null);
      setStock(left);
      onStock?.(left);
    });
    return unsub;
    // onStock only reports back; the subscription depends on the line alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.productId, item.sku]);

  const maxQty = stock ?? item.quantity;
  const outOfStock = stock !== null && stock <= 0;
  const canChange = !!product && product.variants.length > 1;
  const compareAt = product?.compareAtPrice && product.compareAtPrice > item.price ? product.compareAtPrice : null;

  return (
    <div role="group" aria-label={item.name + ', ' + item.color + ', ' + item.size} className="flex gap-3 px-4 py-3">
      <input
        type="checkbox"
        checked={item.selected}
        aria-label="Pilih produk"
        onChange={e => onToggle(e.target.checked)}
        disabled={outOfStock && !item.selected}
        className="mt-9 h-5 w-5 shrink-0 accent-[var(--accent)]"
      />
      <Link href={`/product/${encodeURIComponent(item.productId)}`} className={`relative h-24 w-24 shrink-0 overflow-hidden rounded-md bg-neutral-100 ${outOfStock ? 'opacity-50' : ''}`}>
        {item.image && <Image src={item.image} alt={item.name} fill sizes="96px" className="object-cover" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className={`line-clamp-1 text-sm ${outOfStock ? 'text-neutral-400' : 'text-neutral-900'}`}>{item.name}</p>
        {canChange ? (
          <button type="button" onClick={() => setChanging(true)}
            className="flex max-w-full items-center gap-1 self-start rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
            <span className="truncate">{item.color}, {item.size}</span><ChevronDown size={12} aria-hidden />
          </button>
        ) : (
          <p className="text-xs text-neutral-500">{item.color}, {item.size}</p>
        )}
        {preorderDays(product) > 0 && <p className="text-xs text-accent">Pre-Order · dikirim dalam {preorderDays(product)} hari</p>}
        {outOfStock ? (
          <div className="mt-auto flex items-center justify-between gap-2">
            <p className="text-xs text-neutral-500">Variasi yang dipilih tidak tersedia</p>
            {canChange && (
              <button type="button" onClick={() => setChanging(true)} className="shrink-0 rounded border border-accent px-2 py-1 text-xs font-medium text-accent">Ubah Variasi</button>
            )}
          </div>
        ) : (
          <div className="mt-auto flex items-end justify-between gap-2">
            <p className="text-sm font-semibold text-accent">
              {formatRupiah(item.price)}
              {compareAt && <span className="ml-1 text-xs font-normal text-neutral-400 line-through">{formatRupiah(compareAt)}</span>}
            </p>
            <div className="flex items-center border border-neutral-300">
              <button aria-label="Kurangi jumlah" onClick={() => onQtyChange(-1, maxQty)} disabled={item.quantity <= 1}
                className="h-7 w-7 text-neutral-700 disabled:opacity-30">−</button>
              <span className="flex h-7 w-9 items-center justify-center border-x border-neutral-300 text-sm">{item.quantity}</span>
              <button aria-label="Tambah jumlah" onClick={() => onQtyChange(1, maxQty)} disabled={item.quantity >= maxQty}
                className="h-7 w-7 text-neutral-700 disabled:opacity-30">+</button>
            </div>
          </div>
        )}
      </div>
      {product && changing && (
        <VariantSheet product={product} item={item} open={changing} onOpenChange={setChanging}
          onPick={choice => { setChanging(false); onChangeVariant(choice); }} />
      )}
    </div>
  );
}
