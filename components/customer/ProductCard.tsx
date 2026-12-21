import Image from 'next/image';
import Link from 'next/link';
import type { Product } from '@/lib/types/product';
import { formatRupiah, formatSoldCount } from '@/lib/format';
import { priceTag } from '@/lib/product/flashSale';
import { priceRange } from '@/lib/product/variantPrice';
import { Badge } from '@/components/ui/Badge';
import { StarRating } from '@/components/ui/StarRating';
import { WishlistButton } from '@/components/customer/WishlistButton';

export function ProductCard({ product }: { product: Product }) {
  const totalStock = product.variants.reduce((sum, v) => sum + (v.stock - v.reserved), 0);
  // Rendered per request on the server, so the time is the request time.
  // eslint-disable-next-line react-hooks/purity
  const tag = priceTag(product, Date.now());
  const discount = tag.discountPct;
  const range = priceRange(product);
  const fromPrice = !tag.flash && range.max > range.min;

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white transition hover:shadow-md">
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
          {discount !== null && (
            <Badge variant="urgent" className="absolute left-1.5 top-1.5">
              -{discount}%
            </Badge>
          )}
          {totalStock <= 0 && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-sm font-semibold text-white">
              Stok Habis
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-2.5">
          <p className="line-clamp-2 text-sm text-neutral-800">{product.name}</p>
          <div className="flex items-baseline gap-1.5">
            <p className="text-base font-semibold text-neutral-900">
              {fromPrice && <span className="mr-0.5 text-[11px] font-normal text-neutral-500">Mulai</span>}
              {formatRupiah(tag.price)}
            </p>
            {tag.flash && <span className="rounded bg-red-600 px-1 text-[10px] font-semibold text-white">Flash</span>}
            {tag.strike && (
              <p className="text-xs text-neutral-400 line-through">{formatRupiah(tag.strike)}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <StarRating value={product.ratingAvg} count={product.ratingCount} />
            <p className="text-xs text-neutral-500">{formatSoldCount(product.soldCount)}</p>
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
