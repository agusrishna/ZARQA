import Image from 'next/image';
import Link from 'next/link';
import type { Product } from '@/lib/types/product';
import { formatRupiah, formatSoldCount, formatDiscountPercent } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { StarRating } from '@/components/ui/StarRating';
import { WishlistButton } from '@/components/customer/WishlistButton';

export function ProductCard({ product }: { product: Product }) {
  const totalStock = product.variants.reduce((sum, v) => sum + (v.stock - v.reserved), 0);
  const discount = product.compareAtPrice ? formatDiscountPercent(product.compareAtPrice, product.price) : null;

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
            <p className="text-base font-semibold text-neutral-900">{formatRupiah(product.price)}</p>
            {product.compareAtPrice && product.compareAtPrice > product.price && (
              <p className="text-xs text-neutral-400 line-through">{formatRupiah(product.compareAtPrice)}</p>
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
