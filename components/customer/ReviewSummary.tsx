import { Star } from 'lucide-react';
import type { Product } from '@/lib/types/product';

export function ReviewSummary({ product }: { product: Product }) {
  const hasRating = !!product.ratingAvg && !!product.ratingCount;

  return (
    <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3">
      <Star size={20} className="fill-neutral-900 text-neutral-900" />
      <div>
        <p className="text-sm font-semibold text-neutral-900">
          {hasRating ? product.ratingAvg!.toFixed(1) : '-'}
          <span className="ml-1 text-xs font-normal text-neutral-500">
            ({hasRating ? product.ratingCount : 0} ulasan)
          </span>
        </p>
      </div>
    </div>
  );
}
