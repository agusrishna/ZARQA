import Image from 'next/image';
import Link from 'next/link';
import type { Product } from '@/lib/types/product';
import { formatRupiah, formatSoldCount } from '@/lib/format';
import { payRange, priceTag } from '@/lib/product/flashSale';
import { StarRating } from '@/components/ui/StarRating';
import { WishlistButton } from '@/components/customer/WishlistButton';

export function ProductCard({ product }: { product: Product }) {
  const totalStock = product.variants.reduce((sum, v) => sum + (v.stock - v.reserved), 0);
  // Rendered per request on the server, so the time is the request time.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const tag = priceTag(product, now);
  const discount = tag.discountPct;
  const range = payRange(product, now);
  const fromPrice = range.max > range.min;

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-md bg-white transition hover:shadow-md">
      <Link href={`/product/${product.id}`} className="contents">
        <div className="relative aspect-square w-full overflow-hidden bg-neutral-100">
          {product.images[0] && (
            <Image
              src={product.images[0]}
              alt={product.name}
              fill
              loading="lazy"
              sizes="(max-width: 768px) 50vw, 25vw"
              className="object-cover transition group-hover:scale-105"
            />
          )}
          {totalStock <= 0 && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-sm font-semibold text-white">
              Stok Habis
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-2">
          <p className="line-clamp-2 min-h-10 text-sm leading-5 text-neutral-900">
            {tag.flash && <span className="mr-1 rounded-sm bg-accent px-1 py-0.5 text-[10px] font-semibold text-white">Flash Sale</span>}
            {product.condition === 'used' && <span className="mr-1 rounded-sm border border-neutral-500 px-1 text-[10px] font-semibold text-neutral-700">Bekas</span>}
            {!!product.preorderDays && <span className="mr-1 rounded-sm border border-accent px-1 text-[10px] font-semibold text-accent">Pre-Order</span>}
            {product.name}
          </p>
          <div className="mt-auto flex flex-wrap items-center gap-x-1.5">
            <p className="text-base font-semibold text-accent">
              {fromPrice && <span className="mr-0.5 text-[11px] font-normal text-neutral-600">Mulai</span>}
              {formatRupiah(tag.price)}
            </p>
            {discount !== null && <span className="rounded-sm bg-accent-soft px-1 text-[11px] font-semibold text-accent">-{discount}%</span>}
          </div>
          <div className="flex min-h-4 items-center gap-1.5 text-xs text-neutral-600">
            <StarRating value={product.ratingAvg} />
            {!!product.ratingAvg && product.soldCount > 0 && <span aria-hidden="true" className="text-neutral-300">|</span>}
            {product.soldCount > 0 && <p>{formatSoldCount(product.soldCount)}</p>}
          </div>
        </div>
      </Link>
      <WishlistButton
        productId={product.id}
        className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1.5 shadow-sm"
      />
    </div>
  );
}
