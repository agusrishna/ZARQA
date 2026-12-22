'use client';

import Link from 'next/link';
import { ChevronRight, Ellipsis, Sparkles } from 'lucide-react';
import type { Product } from '@/lib/types/product';
import { Thumb } from '@/components/seller/SellerUi';
import { formatRupiah } from '@/lib/format';
import { cn } from '@/lib/cn';
import { preorderDays } from '@/lib/product/preorder';
import { priceRange } from '@/lib/product/variantPrice';
import { toMs } from '@/lib/product/flashSale';
import { formatWib } from '@/lib/storefront/campaigns';
import { reservedOf, stockOf } from '@/lib/seller/productDraft';
import { flashState, type ProductHint } from '@/lib/seller/productList';

const Tag = ({ children }: { children: React.ReactNode }) => <span className="rounded-sm border border-accent px-1.5 text-xs leading-5 text-accent">{children}</span>;
const plain = 'border-neutral-300 text-neutral-900';
const action = 'flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-lg border bg-white px-2 text-sm disabled:opacity-40';

export function ProductListCard({ product, hint, nowMs, picked, canFlash, onPick, onMore, busy }: {
  product: Product; hint: ProductHint | null; nowMs: number; picked: boolean; canFlash: boolean;
  onPick?: () => void; onMore: () => void; busy: boolean;
}) {
  const edit = `/seller/products/${encodeURIComponent(product.id)}/edit`;
  const { min, max } = priceRange(product);
  const flash = flashState(product, nowMs);
  const days = preorderDays(product);
  const reserved = reservedOf(product);
  const publishAt = product.isActive ? undefined : toMs(product.publishAt);
  return (
    <article aria-label={product.name} className="rounded-xl bg-white p-3">
      <div className="flex gap-3">
        <Link href={edit} aria-label={`Ubah ${product.name}`} className="shrink-0"><Thumb src={product.images?.[0]} size={72} /></Link>
        <div className="min-w-0 flex-1">
          <Link href={edit} className="line-clamp-2 text-[15px] leading-5 text-neutral-900">{product.name}</Link>
          <p className="mt-1 flex flex-wrap gap-1 empty:hidden">
            {publishAt && <Tag>Tayang {formatWib(publishAt / 1000)}</Tag>}
            {days > 0 && <Tag>Pre-Order {days} hari</Tag>}
            {flash && <Tag>{flash === 'live' ? 'Flash Sale' : 'Flash Sale terjadwal'}</Tag>}
            {(product.compareAtPrice ?? 0) > product.price && <Tag>Harga coret</Tag>}
            {picked && <Tag>Top Pick</Tag>}
          </p>
          <p className="mt-1 text-[15px] font-medium text-neutral-900">{min === max ? formatRupiah(min) : `${formatRupiah(min)} - ${formatRupiah(max)}`}</p>
          <Link href={`${edit}?bagian=variasi`} aria-label={`Variasi dan stok ${product.name}`} className="mt-2 flex items-center gap-2 text-[13px] text-neutral-600">
            <span className="grid min-w-0 flex-1 grid-cols-2 gap-x-2 gap-y-1">
              <span>Terjual <span className="text-neutral-900">{(product.soldCount ?? 0).toLocaleString('id-ID')}</span></span>
              <span>Stok <span className="text-neutral-900">{stockOf(product).toLocaleString('id-ID')}</span></span>
              {reserved > 0 && <span className="col-span-2">Sedang dipesan <span className="text-neutral-900">{reserved.toLocaleString('id-ID')}</span></span>}
            </span>
            <ChevronRight size={18} className="shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
      {hint && (
        <Link href={hint.href} className="mt-3 flex items-center gap-2 rounded-md bg-accent-soft px-3 py-2 text-sm text-accent">
          <Sparkles size={17} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{hint.text}</span>
          <span className="flex shrink-0 items-center">{hint.action}<ChevronRight size={16} aria-hidden="true" /></span>
        </Link>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onMore} aria-label={`Pilihan lain untuk ${product.name}`} className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-neutral-300 text-neutral-800"><Ellipsis size={18} aria-hidden="true" /></button>
        <Link href={`${edit}?bagian=${canFlash ? 'flash' : 'variasi'}`} className={cn(action, plain)}>{canFlash ? 'Flash Sale' : 'Atur Stok'}</Link>
        <Link href={edit} className={cn(action, 'border-accent text-accent')}>Ubah</Link>
        {onPick && product.isActive && <button type="button" onClick={onPick} disabled={busy} aria-pressed={picked} className={cn(action, plain)}>{picked ? 'Lepas Pick' : 'Top Pick'}</button>}
      </div>
    </article>
  );
}
